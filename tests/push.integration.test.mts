import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import webpush from "web-push";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { deletePushSubscription, pushPublicKey, pushToUser, savePushSubscription } = await import("../src/features/notifications/push");

let userId = "";
const subscription = (name: string) => ({ endpoint: `https://push.example.test/${name}-${randomUUID()}`, keys: { p256dh: "p256dh-key", auth: "auth-key" } });
const alert = { title: "Asra mentioned you in #general", body: "Can you check this?", url: "/w/x/chat/y" };

before(async () => {
  userId = (await db.user.create({ data: { name: "Push Person", email: `synk-push-${randomUUID()}@example.test` } })).id;
});

after(async () => {
  await db.user.deleteMany({ where: { id: userId } });
  await db.$disconnect();
});

test("push stays hidden and silent without VAPID keys", async () => {
  delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;
  assert.equal(pushPublicKey(), null);
  assert.equal(await pushToUser(userId, alert, async () => assert.fail("nothing should be sent")), 0);
});

test("each device gets the alert, and expired devices are forgotten", async () => {
  const keys = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey; process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  assert.equal(pushPublicKey(), keys.publicKey);
  await assert.rejects(savePushSubscription(userId, { endpoint: "http://insecure.example.test/x", keys: { p256dh: "a", auth: "b" } }));

  const phone = subscription("phone"), laptop = subscription("laptop");
  await savePushSubscription(userId, phone);
  await savePushSubscription(userId, laptop);
  const sent: { endpoint: string; payload: string }[] = [];
  const delivered = await pushToUser(userId, alert, async (target, payload) => {
    if (target.endpoint === laptop.endpoint) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    sent.push({ endpoint: target.endpoint, payload });
  });
  assert.equal(delivered, 1);
  assert.deepEqual(sent, [{ endpoint: phone.endpoint, payload: JSON.stringify(alert) }]);
  assert.deepEqual((await db.pushSubscription.findMany({ where: { userId } })).map(row => row.endpoint), [phone.endpoint]);

  await deletePushSubscription(userId, { endpoint: phone.endpoint });
  assert.equal(await db.pushSubscription.count({ where: { userId } }), 0);
  delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;
});
