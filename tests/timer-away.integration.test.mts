import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { encode } from "next-auth/jwt";
import { io as connect, type Socket } from "socket.io-client";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NEXTAUTH_SECRET ??= "integration-only-not-a-production-secret-123456789";
for (const name of ["MAILTRAP_HOST", "MAILTRAP_PORT", "MAILTRAP_USER", "MAILTRAP_PASS", "MAILTRAP_API_TOKEN", "MAIL_FROM", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) process.env[name] = "";
const { db } = await import("../src/lib/db");
const { createWorkspace } = await import("../src/features/workspaces/service");
const { createProject, getProject } = await import("../src/features/projects/service");
const { createTicket } = await import("../src/features/tickets/service");
const { startTimer } = await import("../src/features/time/service");
const { alertForgottenTimers } = await import("../src/features/time/away");
const { processDueJobs } = await import("../src/features/schedule/tick");
const { attachRealtime } = await import("../src/server/socket");
const { realtime, setRealtime } = await import("../src/lib/realtime");

// nadia and omar are admins who can open the project; zara is an admin who cannot. asra is a member, gul a guest.
let nadia: string, omar: string, zara: string, asra: string, gul: string;
let workspaceId: string, projectId: string, ticketId: string;
const users: string[] = [];
const at = (iso: string) => new Date(iso);
// Who has closed Synk, and when, in the job's tests. Everyone else is online.
const gone = new Map<string, Date>();
const announced: string[] = [];

before(async () => {
  for (const name of ["Nadia Admin", "Omar Admin", "Zara Admin", "Asra Khan", "Gul Guest"]) {
    users.push((await db.user.create({ data: { name, email: `synk-away-${randomUUID()}@example.test` } })).id);
  }
  [nadia, omar, zara, asra, gul] = users;
  workspaceId = (await createWorkspace(nadia, { name: "Away workspace" })).id;
  await db.membership.createMany({ data: [{ workspaceId, userId: omar, role: "ADMIN" }, { workspaceId, userId: zara, role: "ADMIN" }, { workspaceId, userId: asra }, { workspaceId, userId: gul, role: "GUEST" }] });
  projectId = (await createProject(nadia, workspaceId, { name: "Cafe launch", key: "CAF" })).id;
  await db.projectAccess.createMany({ data: [omar, asra, gul].map(userId => ({ projectId, userId, level: "WRITE" as const })) });
  ticketId = (await createTicket(nadia, { boardId: (await getProject(nadia, projectId)).boards[0].id, title: "Print the menu" })).id;
});

beforeEach(async () => {
  gone.clear();
  await db.timeEntry.deleteMany({ where: { projectId } });
  await db.notification.deleteMany({ where: { recipientId: { in: users } } });
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "ALERT" } });
  announced.length = 0;
  setRealtime({
    publish: async () => {}, disconnectSession: () => {}, revokeUser: () => {}, offlineSince: userId => gone.get(userId)?.getTime() ?? null,
    notifyUser: async (_userId, announcement) => { if (announcement) announced.push(announcement.title); },
  });
});

after(async () => {
  setRealtime(undefined);
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("someone counts as gone only once their last tab closes, and a refresh brings them back", async () => {
  const http = createServer((_request, response) => response.end());
  await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
  const url = process.env.NEXTAUTH_URL = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
  const server = attachRealtime(http);
  const tabs: Socket[] = [];
  const openTab = async () => {
    const session = await db.loginSession.create({ data: { userId: nadia, expiresAt: new Date(Date.now() + 3_600_000) } });
    const token = await encode({ token: { sub: nadia, sessionId: session.id }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 3600 });
    const tab = connect(url, { transports: ["websocket"], reconnection: false, extraHeaders: { Origin: url, Cookie: `next-auth.session-token=${token}` } });
    tabs.push(tab);
    await new Promise<void>((resolve, reject) => { tab.once("connect", resolve); tab.once("connect_error", reject); });
    return tab;
  };
  // Closes a tab and waits until the server has noticed.
  const closeTab = async (tab: Socket, left: number) => {
    tab.disconnect();
    for (let tries = 0; server.sockets.sockets.size !== left && tries < 500; tries++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(server.sockets.sockets.size, left);
  };
  const since = () => realtime()!.offlineSince!(nadia);
  try {
    const start = since()!;
    assert.ok(start <= Date.now()); // not seen yet, so gone since the server started
    const first = await openTab(), second = await openTab();
    assert.equal(since(), null);
    await closeTab(first, 1);
    assert.equal(since(), null);

    const closing = Date.now();
    await closeTab(second, 0);
    assert.ok(since()! >= closing && since()! <= Date.now());
    const refreshed = await openTab();
    assert.equal(since(), null);
    await closeTab(refreshed, 0);
    assert.ok(since()! > closing);
    assert.equal(realtime()!.offlineSince!("never-seen"), start);
  } finally {
    tabs.forEach(tab => tab.disconnect());
    await new Promise<void>(resolve => server.close(() => resolve()));
    setRealtime(undefined);
  }
});

// Clocks are in 2020: test files share one database, and the scheduler test below must not do another file's work.
const start = async (userId = asra, startedAt = "2020-03-10T09:00:00Z") => (await startTimer(userId, { ticketId }, at(startedAt))).entry.id;
const endOf = async (entryId: string) => (await db.timeEntry.findUniqueOrThrow({ where: { id: entryId } })).endedAt?.toISOString() ?? null;
const run = async (now: string) => (await alertForgottenTimers(at(now))).alerted;
// Every timer alert stored, including any the recipient would not be shown: who got it, about whom, and its words.
const alerts = async () => (await db.notification.findMany({ where: { type: "TIMER_AWAY", recipientId: { in: users } }, include: { recipient: true, actor: true } }))
  .map(row => [row.recipient.name, row.actor?.name ?? null, row.detail].join(" | ")).sort();
const RUNNING = ["Asra Khan |  | is still running on", "Nadia Admin | Asra Khan | left Synk with the timer running on", "Omar Admin | Asra Khan | left Synk with the timer running on"];
const PAUSED = ["Asra Khan |  | was paused on", "Nadia Admin | Asra Khan | left Synk, so the timer was paused on", "Omar Admin | Asra Khan | left Synk, so the timer was paused on"];

test("ten minutes after someone leaves, they and the admins who can open the project are told, once", async () => {
  const entry = await start();
  assert.equal(await run("2020-03-10T12:00:00Z"), 0); // still online
  gone.set(asra, at("2020-03-10T12:00:00Z"));
  assert.equal(await run("2020-03-10T12:09:00Z"), 0);
  assert.equal(await run("2020-03-10T12:10:00Z"), 1);
  assert.deepEqual(await alerts(), RUNNING); // not Zara, who cannot open the project, and not the guest
  const { key } = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
  assert.deepEqual(announced.sort(), [`Asra Khan left Synk with the timer running on ${key} · Print the menu`, `Asra Khan left Synk with the timer running on ${key} · Print the menu`, `Your timer is still running on ${key} · Print the menu`]);
  assert.equal(await endOf(entry), null); // the timer keeps running

  assert.equal(await run("2020-03-10T12:10:15Z"), 0);
  gone.delete(asra);
  assert.equal(await run("2020-03-10T13:00:00Z"), 0);
  gone.set(asra, at("2020-03-10T14:00:00Z")); // leaves again with the same timer
  assert.equal(await run("2020-03-10T15:00:00Z"), 0);
  assert.equal((await alerts()).length, 3);
});

test("coming back within ten minutes starts the count again", async () => {
  await start();
  gone.set(asra, at("2020-03-10T10:00:00Z"));
  assert.equal(await run("2020-03-10T10:08:00Z"), 0);
  gone.set(asra, at("2020-03-10T10:09:00Z")); // back for a moment, then gone again
  assert.equal(await run("2020-03-10T10:18:00Z"), 0);
  assert.equal(await run("2020-03-10T10:19:00Z"), 1);
});

test("overlapping scheduler runs tell everyone once, and pause once", async () => {
  for (const [timerAway, expected] of [["ALERT", RUNNING], ["PAUSE", PAUSED]] as const) {
    await db.workspace.update({ where: { id: workspaceId }, data: { timerAway } });
    await start();
    gone.set(asra, at("2020-03-10T10:00:00Z"));
    const now = at("2020-03-10T10:10:00Z");
    const runs = await Promise.all([alertForgottenTimers(now), alertForgottenTimers(now), alertForgottenTimers(now)]);
    assert.equal(runs.reduce((sum, result) => sum + result.alerted, 0), 1);
    assert.deepEqual(await alerts(), expected);
    await db.notification.deleteMany({ where: { recipientId: { in: users } } });
    await db.timeEntry.deleteMany({ where: { projectId } });
  }
});

test("pausing ends the timer at the moment they left, and says so", async () => {
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "PAUSE" } });
  const entry = await start();
  gone.set(asra, at("2020-03-10T10:20:30.123Z"));
  assert.equal(await run("2020-03-10T10:30:30.122Z"), 0);
  assert.equal(await endOf(entry), null);
  assert.equal(await run("2020-03-10T10:45:00Z"), 1);
  assert.equal(await endOf(entry), "2020-03-10T10:20:30.123Z");
  assert.deepEqual(await alerts(), PAUSED);
  assert.equal(await run("2020-03-10T11:00:00Z"), 0);
});

test("a timer already over 24 hours is paused at its 24-hour limit", async () => {
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "PAUSE" } });
  const entry = await start(asra, "2020-03-08T09:00:00Z");
  gone.set(asra, at("2020-03-10T10:00:00Z"));
  assert.equal(await run("2020-03-10T10:10:00Z"), 1);
  assert.equal(await endOf(entry), "2020-03-09T09:00:00.000Z");
});

test("someone who is back, or whose timer was just stopped, is not paused after all", async () => {
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "PAUSE" } });
  const entry = await start();
  // Gone when the job looks for forgotten timers, back by the time it holds the lock.
  let asked = 0;
  setRealtime({ ...realtime()!, offlineSince: userId => userId === asra && asked++ === 0 ? at("2020-03-10T10:00:00Z").getTime() : null });
  assert.equal(await run("2020-03-10T10:10:00Z"), 0);
  assert.equal(asked, 2);
  assert.equal(await endOf(entry), null);

  // Stopped from elsewhere while the job waits for the same lock.
  setRealtime({ ...realtime()!, offlineSince: userId => userId === asra ? at("2020-03-10T10:00:00Z").getTime() : null });
  let job!: Promise<number>;
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT 1 FROM "User" WHERE "id" = ${asra} FOR UPDATE`;
    job = run("2020-03-10T10:10:00Z");
    await new Promise(resolve => setTimeout(resolve, 300));
    await tx.timeEntry.update({ where: { id: entry }, data: { endedAt: at("2020-03-10T10:05:00Z") } });
  });
  assert.equal(await job, 0);
  assert.equal(await endOf(entry), "2020-03-10T10:05:00.000Z");
  assert.deepEqual(await alerts(), []);
});

test("a workspace can turn it off, and nothing happens without live connections", async () => {
  const entry = await start();
  gone.set(asra, at("2020-03-10T10:00:00Z"));
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "OFF" } });
  assert.equal(await run("2020-03-10T12:00:00Z"), 0);
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "PAUSE" } });
  setRealtime(undefined);
  assert.equal(await run("2020-03-10T12:00:00Z"), 0);
  assert.equal(await endOf(entry), null);
  assert.deepEqual(await alerts(), []);
});

test("an admin who leaves hears about their own timer, and the other admins about them", async () => {
  await start(omar);
  gone.set(omar, at("2020-03-10T10:00:00Z"));
  assert.equal(await run("2020-03-10T10:10:00Z"), 1);
  assert.deepEqual(await alerts(), ["Nadia Admin | Omar Admin | left Synk with the timer running on", "Omar Admin |  | is still running on"]);
});

test("a guest hears about their own timer, never about anyone else's", async () => {
  await start(gul);
  gone.set(gul, at("2020-03-10T10:00:00Z"));
  assert.equal(await run("2020-03-10T10:10:00Z"), 1);
  assert.deepEqual(await alerts(), ["Gul Guest |  | is still running on", "Nadia Admin | Gul Guest | left Synk with the timer running on", "Omar Admin | Gul Guest | left Synk with the timer running on"]);
});

test("someone who lost the project since is not told about its ticket, but the admins are", async () => {
  await start();
  gone.set(asra, at("2020-03-10T10:00:00Z"));
  await db.projectAccess.delete({ where: { projectId_userId: { projectId, userId: asra } } });
  try {
    assert.equal(await run("2020-03-10T10:10:00Z"), 1);
    assert.equal(await run("2020-03-10T10:10:15Z"), 0);
    assert.deepEqual(await alerts(), RUNNING.slice(1));
  } finally { await db.projectAccess.create({ data: { projectId, userId: asra, level: "WRITE" } }); }
});

test("someone never seen after starting the timer is left alone, but a restart counts from the restart", async () => {
  for (const timerAway of ["ALERT", "PAUSE"] as const) {
    await db.workspace.update({ where: { id: workspaceId }, data: { timerAway } });
    const entry = await start();
    gone.set(asra, at("2020-03-10T08:59:59Z")); // last seen, or the server's start, before the timer
    assert.equal(await run("2020-03-10T18:00:00Z"), 0);
    assert.equal(await endOf(entry), null);
  }
  const entry = await start(asra, "2020-03-10T09:30:00Z");
  gone.set(asra, at("2020-03-10T12:00:00Z")); // the server restarted at noon and has not seen them since
  assert.equal(await run("2020-03-10T12:09:59Z"), 0);
  assert.equal(await run("2020-03-10T12:10:00Z"), 1);
  assert.equal(await endOf(entry), "2020-03-10T12:00:00.000Z");
});

test("changing the setting to pause also stops a timer people already know about, without telling them twice", async () => {
  const entry = await start();
  gone.set(asra, at("2020-03-10T10:00:00Z"));
  assert.equal(await run("2020-03-10T10:10:00Z"), 1);
  await db.workspace.update({ where: { id: workspaceId }, data: { timerAway: "PAUSE" } });
  assert.equal(await run("2020-03-10T10:10:15Z"), 0);
  assert.equal(await endOf(entry), "2020-03-10T10:00:00.000Z");
  assert.deepEqual(await alerts(), RUNNING);
});

test("the scheduler runs the check", async () => {
  await start();
  gone.set(asra, at("2020-03-10T10:00:00Z"));
  assert.equal((await processDueJobs(at("2020-03-10T10:10:00Z"))).awayTimers, 1);
});
