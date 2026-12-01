import webpush from "web-push";
import { z } from "zod";
import { db } from "../../lib/db";
import type { Announcement } from "./service";

// Web push is on when VAPID keys are set (npx web-push generate-vapid-keys). Without them it stays hidden.
const config = () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY, privateKey = process.env.VAPID_PRIVATE_KEY;
  return publicKey && privateKey ? { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || "mailto:admin@synk.local" } : null;
};
export const pushPublicKey = () => config()?.publicKey ?? null;

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2000).refine(url => url.startsWith("https://"), "Push endpoints use https."),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export async function savePushSubscription(userId: string, input: unknown) {
  const { endpoint, keys } = subscriptionSchema.parse(input);
  await db.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { userId, p256dh: keys.p256dh, auth: keys.auth },
  });
  return { subscribed: true };
}

export async function deletePushSubscription(userId: string, input: unknown) {
  const { endpoint } = z.object({ endpoint: z.string().max(2000) }).parse(input);
  await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
  return { subscribed: false };
}

type Send = (subscription: webpush.PushSubscription, payload: string) => Promise<unknown>;

// Sends an alert to each of the person's browsers. The service worker shows it only when no Synk tab has focus.
export async function pushToUser(userId: string, announcement: Announcement, send?: Send) {
  const keys = config();
  if (!keys) return 0;
  const deliver: Send = send ?? ((subscription, payload) => webpush.sendNotification(subscription, payload, { vapidDetails: keys, TTL: 3600 }));
  const subscriptions = await db.pushSubscription.findMany({ where: { userId } });
  const payload = JSON.stringify(announcement);
  const results = await Promise.allSettled(subscriptions.map(row => deliver({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload)));
  // 404 and 410 mean the browser unsubscribed: forget it.
  const gone = subscriptions.filter((_, index) => {
    const result = results[index];
    return result.status === "rejected" && [404, 410].includes((result.reason as { statusCode?: number })?.statusCode ?? 0);
  });
  if (gone.length) await db.pushSubscription.deleteMany({ where: { id: { in: gone.map(row => row.id) } } });
  return results.filter(result => result.status === "fulfilled").length;
}
