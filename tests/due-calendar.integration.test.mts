import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NEXTAUTH_SECRET ??= "integration-only-not-a-production-secret-123456789";
const saved = { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET };
Object.assign(process.env, { GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" });
const { db } = await import("../src/lib/db");
const { siteUrl } = await import("../src/lib/site");
const { authOptions } = await import("../src/lib/auth");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createProject, getProject, setProjectAccess } = await import("../src/features/projects/service");
const { createTicket, deleteTicket, updateTicket } = await import("../src/features/tickets/service");
const { DUE_CALENDAR_SCOPE, getDueCalendar, setDueCalendar, syncDueCalendars } = await import("../src/features/account/due-calendar");

// A stand-in for Google that keeps calendars and events in memory and answers as Google documents: 409 for an id that
// exists, 410 for an event deleted twice, and updating a deleted event brings it back.
type Event = { id: string; status: string; summary: string; start: { date: string }; end: { date: string }; reminders: { overrides: { minutes: number }[] } };
const calendars = new Map<string, { body: object; owner: string; events: Map<string, Event> }>();
const tokens = new Map<string, string>(); // access token -> person
const revoked = new Set<string>(); // people who removed Synk's access
const calls: string[] = []; // "POST calendar", "PUT event", "refresh"
// Called before each answer. A test can return another answer, throw a network error, or do something in the meantime.
let trouble: (call: string) => Response | null | Promise<Response | null> = () => null;
const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });
const fail = (code: number, reason: string) => json({ error: { code, errors: [{ reason }] } }, code);
const offline = () => { throw new TypeError("fetch failed"); };

async function calendarApi(method: string, path: string, token: string, body: Event) {
  const [, calendarId, events, eventId] = path.split("/").map(decodeURIComponent);
  const owner = tokens.get(token), call = `${method} ${events ? "event" : "calendar"}`;
  if (!owner || revoked.has(owner)) return fail(401, "authError");
  calls.push(call);
  const instead = await trouble(call);
  if (instead) return instead;
  if (!calendarId) {
    const id = `cal-${randomUUID()}@group.calendar.google.com`;
    calendars.set(id, { body, owner, events: new Map() });
    return json({ id });
  }
  const calendar = calendars.get(calendarId);
  if (!calendar || calendar.owner !== owner) return fail(404, "notFound");
  if (!events) { calendars.delete(calendarId); return new Response(null, { status: 204 }); }
  const id = eventId ?? body.id, known = calendar.events.get(id);
  if (method === "POST" && known) return fail(409, "duplicate");
  if (method !== "POST" && !known) return fail(404, "notFound");
  if (method === "DELETE") {
    if (known!.status === "cancelled") return fail(410, "deleted");
    known!.status = "cancelled";
    return new Response(null, { status: 204 });
  }
  const valid = /^[a-v0-9]{5,1024}$/.test(id) && /^\d{4}-\d\d-\d\d$/.test(body.end.date) && body.end.date > body.start.date
    && body.reminders.overrides.length <= 5 && body.reminders.overrides.every(({ minutes }) => minutes >= 0 && minutes <= 40320);
  if (!valid) return fail(400, "invalid");
  calendar.events.set(id, { ...body, id });
  return json({ id });
}

async function tokenApi(refreshToken: string) {
  calls.push("refresh");
  const instead = await trouble("refresh");
  if (instead) return instead;
  const owner = refreshToken.replace("refresh-", "");
  if (revoked.has(owner)) return json({ error: "invalid_grant" }, 400);
  const token = `token-${randomUUID()}`;
  tokens.set(token, owner);
  return json({ access_token: token, expires_in: 3600 });
}

let admin: string, asra: string, bilal: string, workspaceId: string, projectId: string, boardId: string, todo: string, done: string;
const users: string[] = [];
const realFetch = globalThis.fetch;
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const ticket = (title: string, extra: object = {}) => createTicket(admin, { boardId, title, assigneeId: asra, dueDate: day(5), ...extra });
const edit = (id: string, change: object) => updateTicket(admin, id, change);
const on = (userId = asra) => setDueCalendar(userId, { enabled: true });
const off = (userId = asra) => setDueCalendar(userId, { enabled: false });
const calendarOf = async (userId: string) => calendars.get((await db.user.findUniqueOrThrow({ where: { id: userId } })).dueCalendarId ?? "");
const eventsOf = async (userId: string) => [...(await calendarOf(userId))?.events.values() ?? []].filter(event => event.status !== "cancelled").map(event => `${event.start.date} ${event.summary}`).sort();
// Each run of the scheduler is two minutes after the last one.
let clock = Date.now();
const run = () => syncDueCalendars(new Date(clock += 2 * 60_000));
async function connect(userId = asra) {
  revoked.delete(userId);
  tokens.set(`token-${userId}`, userId);
  await db.account.deleteMany({ where: { userId } });
  await db.account.create({ data: { userId, type: "oauth", provider: "google", providerAccountId: `google-${userId}`, access_token: `token-${userId}`, refresh_token: `refresh-${userId}`, expires_at: Math.floor(Date.now() / 1000) + 3600, scope: `openid email ${DUE_CALENDAR_SCOPE}` } });
}

before(async () => {
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input)), body = String(init.body ?? "");
    assert.ok(init.signal, "every request has a time limit");
    if (url.host === "oauth2.googleapis.com") return tokenApi(new URLSearchParams(body).get("refresh_token")!);
    assert.equal(url.host, "www.googleapis.com");
    return calendarApi(init.method!, url.pathname.replace("/calendar/v3/calendars", ""), new Headers(init.headers).get("Authorization")!.replace("Bearer ", ""), body ? JSON.parse(body) : null);
  }) as typeof fetch;
  for (const name of ["Admin", "Asra Khan", "Bilal Ahmed"]) users.push((await db.user.create({ data: { name, email: `synk-due-${randomUUID()}@example.test` } })).id);
  [admin, asra, bilal] = users;
  workspaceId = (await createWorkspace(admin, { name: "Due dates workspace" })).id;
  projectId = (await createProject(admin, workspaceId, { name: "Campus Eats", key: "CAF" })).id;
  for (const id of [asra, bilal]) await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id } })).email);
  const board = (await getProject(admin, projectId)).boards[0];
  boardId = board.id;
  [todo, done] = [false, true].map(isDone => board.columns.find(column => column.isDone === isDone)!.id);
});

// Every test starts without tickets or calendars, and with nobody connected.
beforeEach(async () => {
  calendars.clear(); tokens.clear(); revoked.clear(); calls.length = 0; trouble = () => null;
  await db.ticket.deleteMany({ where: { projectId } });
  await db.dueDateEvent.deleteMany({ where: { userId: { in: users } } });
  await db.account.deleteMany({ where: { userId: { in: users } } });
  await db.user.updateMany({ where: { id: { in: users } }, data: { dueCalendarId: null, dueCalendarSyncedAt: null, dueCalendarAskedAt: null, timezone: "UTC" } });
  for (const userId of [asra, bilal]) await setProjectAccess(admin, projectId, { userId, level: "WRITE" });
});

after(async () => {
  globalThis.fetch = realFetch;
  Object.assign(process.env, { GOOGLE_CLIENT_ID: saved.id ?? "", GOOGLE_CLIENT_SECRET: saved.secret ?? "" });
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("due calendar: asks once, and only someone with an open ticket that is still due", async () => {
  const ask = async () => (await getDueCalendar(asra)).ask;
  await ticket("No date", { dueDate: null });
  await ticket("Overdue", { dueDate: day(-2) });
  await ticket("Finished", { columnId: done });
  await ticket("Someone else's", { assigneeId: bilal });
  assert.deepEqual(await getDueCalendar(asra), { available: true, connected: false, enabled: false, ask: false });
  await ticket("Print the menus");
  assert.equal(await ask(), true);
  await setProjectAccess(admin, projectId, { userId: asra, level: "READ" });
  assert.equal(await ask(), true, "view access is enough");

  assert.equal((await setDueCalendar(asra, { dismissed: true })).ask, false);
  await ticket("Another one");
  assert.equal(await ask(), false);
  for (const input of [{}, { dismissed: false }, { enabled: "yes" }, { enabled: true, dismissed: true }]) await assert.rejects(setDueCalendar(asra, input), (error: Error) => error.name === "ZodError");
});

test("due calendar: turning it on needs Google, then makes one calendar with an event for each ticket", async () => {
  const { id, key } = await ticket("Print the menus");
  await assert.rejects(on(), status(409));
  await connect();
  process.env.GOOGLE_CLIENT_ID = "";
  await assert.rejects(on(), status(503));
  assert.equal((await getDueCalendar(asra)).available, false);
  assert.deepEqual(await run(), { synced: 0 });
  process.env.GOOGLE_CLIENT_ID = "test-client";
  assert.deepEqual(calls, []);

  assert.deepEqual(await on(), { available: true, connected: true, enabled: true, ask: false });
  assert.deepEqual((await calendarOf(asra))!.body, { summary: "Synk due dates", timeZone: "UTC" });
  const [{ id: eventId, ...event }] = (await calendarOf(asra))!.events.values();
  const url = `${siteUrl.origin}/w/${workspaceId}/board?projectId=${projectId}&boardId=${boardId}&ticket=${id}`;
  assert.match(eventId, /^[0-9a-f]{32}$/);
  assert.deepEqual(event, {
    summary: `Due: ${key} · Print the menus`, description: `Open in Synk: ${url}`, source: { title: "Synk", url },
    start: { date: day(5) }, end: { date: day(6) }, status: "confirmed", transparency: "transparent",
    reminders: { useDefault: false, overrides: [19620, 9540, 3780, 900, 360].map(minutes => ({ method: "popup", minutes })) },
  });
  await on();
  assert.deepEqual(calls, ["POST calendar", "POST event"], "turning it on again changes nothing");
});

test("due calendar: turned on in two tabs at once, one calendar is left and it has the events", async () => {
  await connect();
  const { key } = await ticket("Print the menus");
  assert.deepEqual((await Promise.all([on(), on()])).map(setting => setting.enabled), [true, true]);
  assert.equal(calendars.size, 1);
  assert.deepEqual(await eventsOf(asra), [`${day(5)} Due: ${key} · Print the menus`]);
});

test("due calendar: renamed, moved, finished, reassigned and deleted tickets are followed", async () => {
  await connect();
  const [renamed, moved, finished, reassigned, undated, removed] = [await ticket("Renamed"), await ticket("Moved"), await ticket("Finished"), await ticket("Reassigned"), await ticket("Undated"), await ticket("Removed")];
  await on();
  assert.equal((await eventsOf(asra)).length, 6);

  await edit(renamed.id, { title: "New name" });
  await edit(moved.id, { dueDate: day(9) });
  await edit(finished.id, { columnId: done });
  await edit(reassigned.id, { assigneeId: bilal });
  await edit(undated.id, { dueDate: null });
  await deleteTicket(admin, removed.id);
  const added = await ticket("Added", { dueDate: day(1) });
  calls.length = 0;
  assert.deepEqual(await run(), { synced: 1 });
  const wanted = [`${day(5)} Due: ${renamed.key} · New name`, `${day(9)} Due: ${moved.key} · Moved`, `${day(1)} Due: ${added.key} · Added`].sort();
  assert.deepEqual(await eventsOf(asra), wanted);
  assert.deepEqual(calls.sort(), ["DELETE event", "DELETE event", "DELETE event", "DELETE event", "POST event", "PUT event", "PUT event"]);
  assert.equal(await db.dueDateEvent.count({ where: { userId: asra } }), 3);

  calls.length = 0;
  assert.deepEqual(await run(), { synced: 1 });
  assert.deepEqual(calls, [], "nothing changed, so Google is not called");
  assert.deepEqual(await syncDueCalendars(new Date(clock)), { synced: 0 }, "checked at most once a minute");
  await edit(finished.id, { columnId: todo });
  await run();
  assert.deepEqual(await eventsOf(asra), [...wanted, `${day(5)} Due: ${finished.key} · Finished`].sort(), "a reopened ticket comes back");
});

test("due calendar: an overdue ticket stays until it is done, and one that was overdue before is not added", async () => {
  await connect();
  const { id, key } = await ticket("Print the menus", { dueDate: day(1) });
  await ticket("Overdue before", { dueDate: day(-1) });
  await on();
  await syncDueCalendars(new Date(Date.now() + 3 * 86_400_000));
  assert.deepEqual(await eventsOf(asra), [`${day(1)} Due: ${key} · Print the menus`]);
  await edit(id, { columnId: done });
  await syncDueCalendars(new Date(Date.now() + 4 * 86_400_000));
  assert.deepEqual(await eventsOf(asra), []);
});

test("due calendar: today is the person's own day, not the server's", async () => {
  await connect();
  await on();
  await ticket("Due on the 10th", { dueDate: "2031-03-10" });
  // At 20:00 UTC on the 10th it is already the 11th in Karachi, and still the 10th in Los Angeles.
  const evening = Date.parse("2031-03-10T20:00:00Z");
  for (const [minutes, timezone, count] of [[0, "Asia/Karachi", 0], [2, "America/Los_Angeles", 1]] as const) {
    await db.user.update({ where: { id: asra }, data: { timezone } });
    await syncDueCalendars(new Date(evening + minutes * 60_000));
    assert.equal((await eventsOf(asra)).length, count, timezone);
  }
});

test("due calendar: other people's tickets, and projects someone can no longer open, never appear", async () => {
  await connect(); await connect(bilal);
  await ticket("Bilal's own", { assigneeId: bilal });
  const { id, key } = await ticket("Print the menus");
  await on();
  assert.deepEqual(await eventsOf(asra), [`${day(5)} Due: ${key} · Print the menus`]);
  assert.equal(calendars.size, 1, "Bilal did not turn it on");
  await db.projectAccess.delete({ where: { projectId_userId: { projectId, userId: asra } } });
  assert.equal((await db.ticket.findUniqueOrThrow({ where: { id } })).assigneeId, asra); // still assigned, but out of reach
  await run();
  assert.deepEqual(await eventsOf(asra), []);
});

test("due calendar: turning it off removes the calendar, even if it is already gone or Google is down", async () => {
  await connect();
  await ticket("Print the menus");
  await on();
  assert.deepEqual(await off(), { available: true, connected: true, enabled: false, ask: false });
  assert.equal(calendars.size, 0);
  assert.equal(await db.dueDateEvent.count({ where: { userId: asra } }), 0);
  assert.deepEqual(await run(), { synced: 0 });
  calls.length = 0;
  await off();
  assert.deepEqual(calls, [], "it is off already");
  for (const problem of [() => fail(404, "notFound"), () => fail(410, "deleted"), offline]) {
    await on();
    trouble = problem;
    assert.equal((await off()).enabled, false);
    trouble = () => null;
  }
});

test("due calendar: allowing it later replaces the stored Google token, and a normal sign-in leaves it alone", async () => {
  await connect();
  await db.account.updateMany({ where: { userId: asra }, data: { scope: "openid email profile" } });
  const { email, name } = await db.user.findUniqueOrThrow({ where: { id: asra } });
  const signIn = (scope: string, access_token: string) => authOptions.callbacks!.signIn!({
    user: { id: asra, name, email, image: null }, profile: { email: email!, email_verified: true } as object,
    account: { provider: "google", type: "oauth", providerAccountId: `google-${asra}`, access_token, refresh_token: `refresh-${access_token}`, scope },
  });
  assert.equal((await getDueCalendar(asra)).connected, false);
  assert.equal(await signIn(`openid email profile ${DUE_CALENDAR_SCOPE}`, "allowed"), true);
  assert.equal((await getDueCalendar(asra)).connected, true);
  assert.equal(await signIn("openid email profile", "plain"), true);
  assert.equal((await db.account.findFirstOrThrow({ where: { userId: asra } })).access_token, "allowed");
});

const expireToken = () => db.account.updateMany({ where: { userId: asra }, data: { expires_at: Math.floor(Date.now() / 1000) - 10 } });

test("due calendar: a crash after an event was made does not make a second one", async () => {
  await connect();
  const { id, key } = await ticket("Print the menus");
  await on();
  await db.dueDateEvent.updateMany({ where: { ticketId: id }, data: { sent: "" } }); // Google has it, but that was never recorded
  await edit(id, { title: "Print the new menus" });
  assert.deepEqual(await run(), { synced: 1 });
  assert.equal((await calendarOf(asra))!.events.size, 1);
  assert.deepEqual(await eventsOf(asra), [`${day(5)} Due: ${key} · Print the new menus`]);
});

test("due calendar: an event deleted in Google comes back only when its ticket changes", async () => {
  await connect();
  const { id, key } = await ticket("Print the menus");
  await on();
  for (const event of (await calendarOf(asra))!.events.values()) event.status = "cancelled";
  await run();
  assert.deepEqual(await eventsOf(asra), []);
  await edit(id, { dueDate: day(7) });
  await run();
  assert.deepEqual(await eventsOf(asra), [`${day(7)} Due: ${key} · Print the menus`]);
  (await calendarOf(asra))!.events.clear(); // Google no longer knows the event at all
  await edit(id, { dueDate: day(8) });
  await run();
  assert.deepEqual(await eventsOf(asra), [`${day(8)} Due: ${key} · Print the menus`]);
});

test("due calendar: finishing a ticket whose event is already gone in Google is not an error", async () => {
  await connect();
  const finished = [await ticket("Print the menus"), await ticket("Order the cups")];
  await on();
  const { events } = (await calendarOf(asra))!, [deleted, unknown] = events.values();
  deleted.status = "cancelled"; // Google answers 410 for this one
  events.delete(unknown.id); // and 404 for this one
  for (const { id } of finished) await edit(id, { columnId: done });
  assert.deepEqual(await run(), { synced: 1 });
  assert.equal(await db.dueDateEvent.count({ where: { userId: asra } }), 0);
});

test("due calendar: a calendar deleted in Google turns it off, and it can be turned on again", async () => {
  await connect();
  await ticket("Print the menus");
  await on();
  calendars.clear();
  assert.deepEqual(await run(), { synced: 1 }, "it is noticed when there is something to save");
  await ticket("Order the cups");
  assert.deepEqual(await run(), { synced: 0 });
  assert.deepEqual(await getDueCalendar(asra), { available: true, connected: true, enabled: false, ask: false });
  assert.equal(await db.dueDateEvent.count({ where: { userId: asra } }), 0);
  await on();
  assert.equal((await eventsOf(asra)).length, 2);
});

test("due calendar: removed access turns it off and offers Connect again, and other people are still synced", async () => {
  await connect(); await connect(bilal);
  await on(); await on(bilal);
  await ticket("Print the menus");
  const { key } = await ticket("Order the cups", { assigneeId: bilal });
  revoked.add(asra);
  assert.deepEqual(await run(), { synced: 1 });
  assert.deepEqual(await getDueCalendar(asra), { available: true, connected: false, enabled: false, ask: false });
  assert.equal(await db.dueDateEvent.count({ where: { userId: asra } }), 0);
  assert.deepEqual(await eventsOf(bilal), [`${day(5)} Due: ${key} · Order the cups`]);

  // Turning it on after removing access leads to Connect too, not to an error that keeps coming back.
  await connect();
  revoked.add(asra);
  await assert.rejects(on(), status(409));
  assert.equal((await getDueCalendar(asra)).connected, false);

  // Someone who connects again just as the old access is refused keeps the new one.
  await connect(); await expireToken();
  trouble = async call => {
    if (call !== "refresh") return null;
    await db.account.updateMany({ where: { userId: asra }, data: { refresh_token: "refresh-new" } });
    return json({ error: "invalid_grant" }, 400);
  };
  await assert.rejects(on(), status(409));
  assert.equal((await getDueCalendar(asra)).connected, true);
});

test("due calendar: an expired token is replaced before a run or in the middle of it, and only once", async () => {
  await connect();
  await expireToken();
  await ticket("Print the menus");
  await on();
  assert.deepEqual(calls, ["refresh", "POST calendar", "POST event"]);
  await ticket("Order the cups"); await ticket("Clean the oven");
  calls.length = 0;
  trouble = call => { if (call === "refresh") return null; trouble = () => null; tokens.clear(); return fail(401, "authError"); };
  assert.deepEqual(await run(), { synced: 1 });
  assert.deepEqual(calls, ["POST event", "refresh", "POST event", "POST event"]);
  assert.equal((await eventsOf(asra)).length, 3);

  // Refused even with a new token: Synk's access is gone, and it does not keep asking for tokens.
  await ticket("Wash the pans");
  calls.length = 0;
  trouble = call => call === "refresh" ? null : fail(401, "authError");
  assert.deepEqual(await run(), { synced: 0 });
  assert.deepEqual(calls, ["POST event", "refresh", "POST event"]);
  assert.equal((await getDueCalendar(asra)).connected, false);
});

test("due calendar: an outage or a rate limit keeps it on, and the next run finishes the work", async () => {
  await connect();
  await on();
  await ticket("Print the menus"); await ticket("Order the cups");
  for (const problem of [() => fail(503, "backendError"), () => fail(403, "rateLimitExceeded"), offline]) {
    trouble = problem;
    assert.deepEqual(await run(), { synced: 0 });
  }
  await expireToken(); // the token cannot be replaced either
  for (const problem of [() => fail(503, "backendError"), offline]) {
    trouble = problem;
    assert.deepEqual(await run(), { synced: 0 });
  }
  assert.deepEqual(await getDueCalendar(asra), { available: true, connected: true, enabled: true, ask: false });
  trouble = () => null;
  assert.deepEqual(await run(), { synced: 1 });
  assert.equal((await eventsOf(asra)).length, 2);
  assert.equal((await calendarOf(asra))!.events.size, 2);
});

test("due calendar: trouble in the first run does not undo turning it on, but a calendar that was never made does", async () => {
  await connect();
  await ticket("Print the menus");
  for (const problem of [() => fail(500, "backendError"), offline]) {
    trouble = problem;
    await assert.rejects(on(), status(502));
    assert.equal((await getDueCalendar(asra)).enabled, false);
  }
  trouble = call => call === "POST event" ? fail(500, "backendError") : null;
  assert.equal((await on()).enabled, true);
  assert.deepEqual(await eventsOf(asra), []);
  trouble = () => null;
  await run();
  assert.equal((await eventsOf(asra)).length, 1);
});

test("due calendar: a date Google does not take is not tried again, and does not hold up the others", async () => {
  await connect();
  await on();
  await ticket("Print the menus", { dueDate: day(6) });
  await ticket("Someday", { dueDate: "9999-12-31" });
  await edit((await ticket("Moved out of reach")).id, { dueDate: "9999-12-31" });
  await ticket("Order the cups", { dueDate: day(6) });
  assert.deepEqual(await run(), { synced: 1 });
  assert.equal((await eventsOf(asra)).length, 2);
  calls.length = 0;
  await run();
  assert.deepEqual(calls, []);
});

test("due calendar: a long list is sent over several runs", async () => {
  await connect();
  await on();
  await db.ticket.createMany({ data: Array.from({ length: 60 }, (_, index) => ({ projectId, boardId, columnId: todo, key: `CAF-9${index}`, title: `Task ${index}`, assigneeId: asra, dueDate: new Date(day(5)) })) });
  for (const [count, total] of [[50, 50], [10, 60], [0, 60]]) {
    calls.length = 0;
    await run();
    assert.equal(calls.length, count);
    assert.equal((await eventsOf(asra)).length, total);
  }
});

test("due calendar: runs that overlap do the work once", async () => {
  await connect();
  const { id } = await ticket("Print the menus");
  await on();
  await edit(id, { title: "Print the new menus" });
  calls.length = 0;
  const at = new Date(clock += 2 * 60_000);
  const results = await Promise.all(Array.from({ length: 6 }, () => syncDueCalendars(at)));
  assert.equal(results.reduce((sum, { synced }) => sum + synced, 0), 1);
  assert.deepEqual(calls, ["PUT event"]);
});

test("due calendar: turned off in the middle of a run, what that run still sends does not count later", async () => {
  await connect();
  await on();
  const wanted = [await ticket("Print the menus"), await ticket("Order the cups")].map(({ key, title }) => `${day(5)} Due: ${key} · ${title}`).sort();
  let turnedOff = false;
  trouble = async call => {
    if (call === "DELETE calendar") offline(); // so the old calendar still takes events
    if (call === "POST event" && !turnedOff) { turnedOff = true; await off(); }
    return null;
  };
  await run();
  assert.equal((await getDueCalendar(asra)).enabled, false);
  trouble = () => null;
  await on();
  assert.deepEqual(await eventsOf(asra), wanted, "the new calendar has them all");
});

test("due calendar: turned off and on again in the middle of a run, the new calendar is left alone", async () => {
  await connect();
  await on();
  const wanted = [await ticket("Print the menus"), await ticket("Order the cups")].map(({ key, title }) => `${day(5)} Due: ${key} · ${title}`).sort();
  let switched = false;
  trouble = async call => {
    if (call === "POST event" && !switched) { switched = true; await off(); await on(); }
    return null;
  };
  assert.deepEqual(await run(), { synced: 0 }); // the run that was under way finds its calendar gone
  assert.equal((await getDueCalendar(asra)).enabled, true);
  assert.deepEqual(await eventsOf(asra), wanted);
  assert.equal(calendars.size, 1);
});
