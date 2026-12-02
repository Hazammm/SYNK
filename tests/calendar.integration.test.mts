import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const saved = { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET };
Object.assign(process.env, { GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" });
const { db } = await import("../src/lib/db");
const calendar = await import("../src/features/account/calendar");

let userId = "";
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
// Real time: the stored Google token and the status expiry are both checked against the clock.
const now = new Date(Math.floor(Date.now() / 1000) * 1000);
const meeting = [{ start: new Date(now.getTime() - 30 * 60_000).toISOString(), end: new Date(now.getTime() + 30 * 60_000).toISOString() }];
const statusOf = () => db.user.findUniqueOrThrow({ where: { id: userId }, select: { statusText: true, statusEmoji: true, statusExpiresAt: true } });
const tick = (busy: typeof meeting, at = now) => calendar.syncCalendarStatuses(at, async token => { assert.equal(token, "google-token"); return busy; });

before(async () => {
  userId = (await db.user.create({ data: { name: "Calendar Person", email: `synk-cal-${randomUUID()}@example.test` } })).id;
});

after(async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: saved.id ?? "", GOOGLE_CLIENT_SECRET: saved.secret ?? "" });
  await db.user.deleteMany({ where: { id: userId } });
  await db.$disconnect();
});

test("calendar status needs Google Calendar access first", async () => {
  assert.deepEqual(await calendar.getCalendarSetting(userId), { available: true, enabled: false, connected: false });
  await assert.rejects(calendar.setCalendarSetting(userId, { enabled: true }), status(409));
  await db.account.create({ data: { userId, type: "oauth", provider: "google", providerAccountId: randomUUID(), access_token: "google-token", expires_at: Math.floor(Date.now() / 1000) + 3600, scope: `openid email ${calendar.CALENDAR_SCOPE}` } });
  assert.equal((await calendar.setCalendarSetting(userId, { enabled: true })).enabled, true);
});

test("a meeting sets the status until it ends, and clears it after", async () => {
  assert.equal((await tick(meeting)).updated, 1);
  assert.deepEqual(await statusOf(), { statusText: "In a meeting", statusEmoji: "📅", statusExpiresAt: new Date(meeting[0].end) });
  assert.equal((await tick(meeting)).updated, 0, "checked at most once a minute");
  const later = new Date(now.getTime() + 2 * 60_000);
  assert.equal((await tick([], later)).updated, 1);
  assert.equal((await statusOf()).statusText, "");
});

test("a status the person set is never replaced", async () => {
  await db.user.update({ where: { id: userId }, data: { statusText: "On vacation", statusEmoji: "🌴", statusExpiresAt: null, calendarCheckedAt: null } });
  assert.equal((await tick(meeting)).updated, 0);
  assert.equal((await statusOf()).statusText, "On vacation");

  await calendar.setCalendarSetting(userId, { enabled: false });
  assert.equal((await tick(meeting)).updated, 0);
});
