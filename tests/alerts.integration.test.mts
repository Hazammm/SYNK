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
const { announceNotifications, createAutomaticAlerts, emailMissedAlerts, listNotifications } = await import("../src/features/notifications/service");
const { createTicket } = await import("../src/features/tickets/service");
const { getProject, setProjectAccess } = await import("../src/features/projects/service");
const { automaticAlertText } = await import("../src/lib/alert-text");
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

test("unread mentions are emailed once, after the delay, only to people who still want them", async () => {
  process.env.MAILTRAP_API_TOKEN = "test-token"; // configured, but the send function below replaces delivery
  process.env.MAIL_FROM = "noreply@example.test";
  const sent: Array<{ email: string; titles: string[] }> = [];
  const send = async ({ email, alerts }: { email: string; alerts: Array<{ title: string }> }) => { sent.push({ email, titles: alerts.map(alert => alert.title) }); };
  const age = (minutes: number) => db.notification.updateMany({ where: { recipientId: bilal }, data: { createdAt: new Date(Date.now() - minutes * 60_000) } });
  try {
    await updateProfile(bilal, { quietHours: null, notifications: { missedEmail: true } });
    await clearAlerts(bilal);
    await post(asra, generalId, "@Bilal Ahmed can you review?");
    await emailMissedAlerts(new Date(), send);
    assert.equal(sent.length, 0); // too new

    await age(20);
    assert.deepEqual(await emailMissedAlerts(new Date(), send), { emailed: 1 });
    const bilalEmail = (await db.user.findUniqueOrThrow({ where: { id: bilal } })).email;
    assert.deepEqual(sent, [{ email: bilalEmail, titles: ["Asra Khan mentioned you in #general"] }]);
    await emailMissedAlerts(new Date(), send);
    assert.equal(sent.length, 1); // only once

    // Read, turned off, or in a channel Bilal has left: no email.
    sent.length = 0;
    await clearAlerts(bilal);
    await post(asra, generalId, "@Bilal Ahmed second one");
    await db.notification.updateMany({ where: { recipientId: bilal }, data: { readAt: new Date() } });
    await age(20);
    await emailMissedAlerts(new Date(), send);
    await clearAlerts(bilal);
    await updateProfile(bilal, { notifications: { missedEmail: false } });
    await post(asra, generalId, "@Bilal Ahmed third one");
    await age(20);
    await emailMissedAlerts(new Date(), send);
    await updateProfile(bilal, { notifications: { missedEmail: true } });
    const side = await createChannel(asra, workspaceId, { name: `side-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
    await joinChannel(bilal, side.id);
    await clearAlerts(bilal);
    await post(asra, side.id, "@Bilal Ahmed in the side channel");
    const { leaveChannel } = await import("../src/features/chat/service");
    await leaveChannel(bilal, side.id);
    await age(20);
    await emailMissedAlerts(new Date(), send);
    assert.deepEqual(sent, []);

    // Paused: it waits, then goes out once the pause ends.
    await clearAlerts(bilal);
    await post(asra, generalId, "@Bilal Ahmed after the pause");
    await age(20);
    await db.user.update({ where: { id: bilal }, data: { notificationsPausedUntil: new Date(Date.now() + 3_600_000) } });
    await emailMissedAlerts(new Date(), send);
    assert.equal(sent.length, 0);
    await db.user.update({ where: { id: bilal }, data: { notificationsPausedUntil: null } });
    await emailMissedAlerts(new Date(), send);
    assert.equal(sent.length, 1);
  } finally {
    process.env.MAILTRAP_API_TOKEN = "";
    process.env.MAIL_FROM = "";
  }
});

test("without email settings the job does nothing", async () => {
  await clearAlerts(bilal);
  await post(asra, generalId, "@Bilal Ahmed nobody configured email");
  await db.notification.updateMany({ where: { recipientId: bilal }, data: { createdAt: new Date(Date.now() - 20 * 60_000) } });
  let calls = 0;
  assert.deepEqual(await emailMissedAlerts(new Date(), async () => { calls += 1; }), { emailed: 0 });
  assert.equal(calls, 0);
});

test("automatic alerts go out once, with their own words, and follow the due date switch", async () => {
  const project = await db.project.findFirstOrThrow({ where: { workspaceId } });
  await setProjectAccess(admin, project.id, { userId: asra, level: "WRITE" });
  const ticket = await createTicket(admin, { boardId: (await getProject(admin, project.id)).boards[0].id, title: "Print the menu" });
  const announced: { userId: string; title?: string }[] = [];
  setRealtime({ publish: async () => {}, disconnectSession: () => {}, revokeUser: () => {}, notifyUser: async (userId, announcement) => { announced.push({ userId, title: announcement?.title }); } });
  try {
    for (const userId of [asra, bilal]) await clearAlerts(userId);
    const due = { recipientId: asra, ticketId: ticket.id, type: "TICKET_DUE" as const, detail: "due tomorrow", onceKey: `test:${randomUUID()}` };
    assert.equal(await createAutomaticAlerts([due]), 1);
    assert.equal(await createAutomaticAlerts([due]), 0); // the scheduler's next tick
    const [alert] = (await listNotifications(asra)).notifications;
    assert.equal(automaticAlertText(alert), `${ticket.key} · Print the menu is due tomorrow`);
    assert.deepEqual(announced, [{ userId: asra, title: `${ticket.key} · Print the menu is due tomorrow` }]);

    // Someone who left Synk is named; the same alert to that person is about their own timer.
    const away = { ticketId: ticket.id, type: "TIMER_AWAY" as const };
    await createAutomaticAlerts([
      { ...away, recipientId: admin, actorId: asra, detail: "left Synk with the timer running on", onceKey: `test:${randomUUID()}` },
      { ...away, recipientId: asra, detail: "is still running on", onceKey: `test:${randomUUID()}` },
    ]);
    assert.equal(automaticAlertText((await listNotifications(admin)).notifications[0]), `Asra Khan left Synk with the timer running on ${ticket.key} · Print the menu`);
    assert.equal(automaticAlertText((await listNotifications(asra)).notifications[0]), `Your timer is still running on ${ticket.key} · Print the menu`);

    // Turning reminders off stops due date alerts, but not the workspace's timer alerts.
    await updateProfile(asra, { notifications: { dueDates: false } });
    assert.equal(await createAutomaticAlerts([{ ...due, onceKey: `test:${randomUUID()}` }]), 0);
    assert.equal(await createAutomaticAlerts([{ ...away, recipientId: asra, detail: "was paused on", onceKey: `test:${randomUUID()}` }]), 1);

    // Bilal cannot open the project, so an alert about its ticket stays hidden from him.
    await createAutomaticAlerts([{ ...due, recipientId: bilal, onceKey: `test:${randomUUID()}` }]);
    assert.equal((await listNotifications(bilal)).unread, 0);
  } finally { setRealtime(undefined); }
});
