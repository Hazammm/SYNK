import type { NotificationItem } from "./ticket-types";

// How an automatic ticket alert reads in the Activity list, pop-ups and emails: "SYN-12 · Fix login is due in
// 5 days", or "Ali left Synk with the timer running on SYN-12 · Fix login". Null for alerts a person caused.
export function automaticAlertText({ type, ticket, actor, excerpt }: NotificationItem): string | null {
  if (!ticket) return null;
  const name = `${ticket.key} · ${ticket.title}`;
  if (type === "TICKET_DUE") return `${name} is ${excerpt}`;
  if (type === "TIMER_AWAY") return `${actor ? actor.name ?? "Someone" : "Your timer"} ${excerpt} ${name}`;
  return null;
}
