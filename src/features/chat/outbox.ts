import { HttpError, request } from "@/lib/client-http";
import type { ChatMessage } from "@/lib/chat-types";

// Messages written while offline wait here and are sent when the connection comes back. Each keeps its
// clientMessageId, so a send that reached the server before the connection dropped is not posted twice.
const KEY = "synk-outbox";
type Item = { channelId: string; payload: { clientMessageId: string } & Record<string, unknown> };

const read = (): Item[] => { try { return JSON.parse(window.localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const write = (items: Item[]) => items.length ? window.localStorage.setItem(KEY, JSON.stringify(items)) : window.localStorage.removeItem(KEY);

// A failed fetch with no server answer: the network, not the message, is the problem.
export const isOffline = (error: unknown) => !(error instanceof HttpError) && (error instanceof TypeError || !navigator.onLine);

export function queueMessage(item: Item) {
  write([...read().filter(entry => entry.payload.clientMessageId !== item.payload.clientMessageId), item]);
}

let flushing = false;
export async function flushOutbox(onSent: (clientId: string, message: ChatMessage | null) => void) {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (const item of read()) {
      try {
        const result = await request<{ message: ChatMessage }>(`/api/channels/${item.channelId}/messages`, { method: "POST", body: JSON.stringify(item.payload) });
        onSent(item.payload.clientMessageId, result.message);
      } catch (error) {
        if (isOffline(error)) break; // still offline: try again on the next "online"
        onSent(item.payload.clientMessageId, null); // the server refused it; sending again would not help
      }
      write(read().filter(entry => entry.payload.clientMessageId !== item.payload.clientMessageId));
    }
  } finally {
    flushing = false;
  }
}

// On sign-out: empty the outbox and the service worker's saved messages, so the next person on this browser
// never sends or sees someone else's messages.
export function forgetOfflineData() {
  window.localStorage.removeItem(KEY);
  navigator.serviceWorker?.controller?.postMessage({ type: "forget" });
}
