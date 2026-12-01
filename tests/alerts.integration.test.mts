import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
for (const name of ["MAILTRAP_HOST", "MAILTRAP_PORT", "MAILTRAP_USER", "MAILTRAP_PASS", "MAILTRAP_API_TOKEN", "MAIL_FROM"]) process.env[name] = "";
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, joinChannel, listChannels, sendMessage } = await import("../src/features/chat/service");
const { setChannelMuted } = await import("../src/features/chat/manage");
const { getAccount, updateProfile } = await import("../src/features/account/service");
const { announceNotifications, listNotifications } = await import("../src/features/notifications/service");
const { setRealtime } = await import("../src/lib/realtime");

// admin: workspace admin. asra and bilal: members.
let admin: string, asra: string, bilal: string, workspaceId: string, generalId: string;
const users: string[] = [];
const post = (userId: string, channelId: string, body: string) => sendMessage(userId, channelId, { body, clientMessageId: randomUUID() });
const alertTypes = async (userId: string) => (await listNotifications(userId)).notifications.filter(item => item.message).map(item => item.type);
const clearAlerts = (userId: string) => db.notification.deleteMany({ where: { recipientId: userId } });

before(async () => {
  for (const name of ["Admin Person", "Asra Khan", "Bilal Ahmed"]) {
    users.push((await db.user.create({ data: { name, email: `synk-alerts-${randomUUID()}@example.test` } })).id);
  }
  [admin, asra, bilal] = users;
  workspaceId = (await createWorkspace(admin, { name: "Alerts workspace" })).id;
  for (const id of [asra, bilal]) await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id } })).email);
  generalId = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  for (const id of [asra, bilal]) await joinChannel(id, generalId);
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("keyword lists are cleaned and saved on the profile", async () => {
  await updateProfile(bilal, { alertKeywords: [" Deploy ", "deploy", "x", "Outage"] });
  const session = await db.loginSession.create({ data: { userId: bilal, expiresAt: new Date(Date.now() + 3_600_000) } });
  assert.deepEqual((await getAccount(bilal, session.id)).alertKeywords, ["deploy", "outage"]);
});

test("a keyword in a channel you are in alerts you, once", async () => {
  await clearAlerts(bilal);
  await post(asra, generalId, "We deploy at 5pm");
  assert.deepEqual(await alertTypes(bilal), ["CHAT_KEYWORD"]);
  await post(asra, generalId, "Our capital deployment plan"); // not a whole word
  await post(bilal, generalId, "I will deploy"); // your own message
  assert.deepEqual(await alertTypes(bilal), ["CHAT_KEYWORD"]);

  await clearAlerts(bilal);
  await post(asra, generalId, "@channel outage on the deploy box"); // already alerted by @channel
  assert.deepEqual(await alertTypes(bilal), ["CHAT_MENTION"]);
});

test("muted channels, channels you are not in, and the mentions switch stop keyword alerts", async () => {
  const quiet = await createChannel(asra, workspaceId, { name: `quiet-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await joinChannel(bilal, quiet.id);
  await setChannelMuted(bilal, quiet.id, true);
  const other = await createChannel(asra, workspaceId, { name: `other-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await clearAlerts(bilal);
  await post(asra, quiet.id, "deploy now");
  await post(asra, other.id, "deploy now");
  assert.deepEqual(await alertTypes(bilal), []);

  await updateProfile(bilal, { notifications: { mentions: false } });
  await post(asra, generalId, "deploy now");
  assert.deepEqual(await alertTypes(bilal), []);
  await updateProfile(bilal, { notifications: { mentions: true } });
});

const sessionOf = async (userId: string) => (await db.loginSession.create({ data: { userId, expiresAt: new Date(Date.now() + 3_600_000) } })).id;

test("quiet hours are saved as times and can be turned off", async () => {
  await updateProfile(asra, { quietHours: { from: "22:00", to: "08:00" } });
  assert.deepEqual((await getAccount(asra, await sessionOf(asra))).quietHours, { from: "22:00", to: "08:00" });
  await assert.rejects(updateProfile(asra, { quietHours: { from: "25:00", to: "08:00" } }), (error: unknown) => (error as Error).name === "ZodError");
  await assert.rejects(updateProfile(asra, { quietHours: { from: "09:00", to: "09:00" } }), (error: unknown) => (error as Error).name === "ZodError");
  await updateProfile(asra, { quietHours: null });
  assert.equal((await getAccount(asra, await sessionOf(asra))).quietHours, null);
});

test("during quiet hours the alert is kept but does not pop up", async () => {
  const popups: Array<{ userId: string; shown: boolean }> = [];
  setRealtime({
    publish: async () => {}, disconnectSession: () => {}, revokeUser: () => {},
    notifyUser: async (userId, announcement) => { popups.push({ userId, shown: announcement !== null }); },
  });
  try {
    // A window covering every minute of the day except one, so the test does not depend on the clock.
    const now = new Date();
    const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
    const clock = (value: number) => `${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
    await db.user.update({ where: { id: bilal }, data: { timezone: "UTC" } });
    await updateProfile(bilal, { quietHours: { from: clock(minute), to: clock((minute + 1439) % 1440) } });
    await clearAlerts(bilal);
    await post(asra, generalId, "@Bilal Ahmed are you there?");
    const ids = (await db.notification.findMany({ where: { recipientId: bilal }, select: { id: true } })).map(row => row.id);
    assert.equal(ids.length, 1); // kept in the list
    assert.deepEqual(popups.filter(item => item.userId === bilal), [{ userId: bilal, shown: false }]); // sending announced it, quietly

    await updateProfile(bilal, { quietHours: null });
    popups.length = 0;
    await announceNotifications(ids);
    assert.deepEqual(popups.filter(item => item.userId === bilal), [{ userId: bilal, shown: true }]);
  } finally {
    setRealtime(undefined);
  }
});
