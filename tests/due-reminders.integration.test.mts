import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
for (const name of ["MAILTRAP_HOST", "MAILTRAP_PORT", "MAILTRAP_USER", "MAILTRAP_PASS", "MAILTRAP_API_TOKEN", "MAIL_FROM", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) process.env[name] = "";
const { db } = await import("../src/lib/db");
const { createWorkspace } = await import("../src/features/workspaces/service");
const { createProject, getProject, setProjectAccess } = await import("../src/features/projects/service");
const { createTicket, updateTicket } = await import("../src/features/tickets/service");
const { remindDueTickets } = await import("../src/features/tickets/due-reminders");
const { processDueJobs } = await import("../src/features/schedule/tick");
const { setRealtime } = await import("../src/lib/realtime");

// Every clock here is in 2021: the test files share one database, and nothing another file stores is due then.
const DAY = 86_400_000;
const at = (iso: string) => new Date(iso);
// asra is in Karachi (UTC+5), bilal in Los Angeles with read-only access, hana in Auckland.
let admin: string, asra: string, bilal: string, hana: string;
let workspaceId: string, projectId: string, boardId: string, doneColumn: string;
const users: string[] = [];

before(async () => {
  for (const [name, timezone] of [["Admin", ""], ["Asra Khan", "Asia/Karachi"], ["Bilal Ahmed", "America/Los_Angeles"], ["Hana Reid", "Pacific/Auckland"]]) {
    users.push((await db.user.create({ data: { name, timezone, email: `synk-due-${randomUUID()}@example.test` } })).id);
  }
  [admin, asra, bilal, hana] = users;
  workspaceId = (await createWorkspace(admin, { name: "Due dates workspace" })).id;
  await db.membership.createMany({ data: [asra, bilal, hana].map(userId => ({ workspaceId, userId })) });
  projectId = (await createProject(admin, workspaceId, { name: "Cafe launch", key: "CAF" })).id;
  for (const [userId, level] of [[asra, "WRITE"], [bilal, "READ"], [hana, "WRITE"]]) await setProjectAccess(admin, projectId, { userId, level });
  const board = (await getProject(admin, projectId)).boards[0];
  boardId = board.id; doneColumn = board.columns.find(column => column.isDone)!.id;
});

beforeEach(() => db.ticket.deleteMany({ where: { projectId } })); // its alerts go with it

after(async () => {
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

// An open ticket, created long before its reminders start unless told otherwise.
async function ticketDue(dueDate: string, assigneeId: string | null = asra, createdAt = "2021-01-01T00:00:00Z") {
  const { id } = await createTicket(admin, { boardId, title: "Print the menu", dueDate, assigneeId });
  await db.ticket.update({ where: { id }, data: { createdAt: at(createdAt) } });
  return id;
}
// What someone has been reminded of so far, oldest first.
const told = async (userId: string) => (await db.notification.findMany({ where: { recipientId: userId, type: "TICKET_DUE" }, orderBy: { onceKey: "asc" } })).map(row => row.detail);

test("reminders go out 14, 10 and 7 days ahead, every day of the last week, and once when overdue", async () => {
  await ticketDue("2021-03-24");
  const sent: [number, string | null][] = [];
  for (let offset = -20; offset <= 3; offset++) {
    const { reminded } = await remindDueTickets(new Date(Date.parse("2021-03-24T05:00:00Z") + offset * DAY)); // 10:00 in Karachi
    if (reminded) sent.push([offset, (await told(asra)).at(-1)!]);
  }
  assert.deepEqual(sent, [
    [-14, "due in 14 days"], [-10, "due in 10 days"], [-7, "due in 7 days"], [-6, "due in 6 days"], [-5, "due in 5 days"], [-4, "due in 4 days"],
    [-3, "due in 3 days"], [-2, "due in 2 days"], [-1, "due tomorrow"], [0, "due today"], [1, "overdue"],
  ]);
});

test("days are counted where the person is, on either side of midnight", async () => {
  for (const userId of [asra, bilal, hana]) await ticketDue("2021-03-11", userId);
  await ticketDue("2021-03-24", hana); // the furthest ahead a reminder can be from the UTC day
  await remindDueTickets(at("2021-03-09T20:00:00Z"));
  assert.deepEqual((await told(hana)).sort(), ["due in 14 days", "due tomorrow"]); // 9:00 on the 10th
  assert.deepEqual(await told(bilal), ["due in 2 days"]); // noon on the 9th
  assert.deepEqual(await told(asra), []); // 1:00 at night on the 10th

  await db.ticket.deleteMany({ where: { projectId } });
  await ticketDue("2021-03-08", bilal);
  await ticketDue("2021-03-09", bilal);
  await remindDueTickets(at("2021-03-10T07:30:00Z")); // still 23:30 on the 9th in Los Angeles
  assert.deepEqual((await told(bilal)).sort(), ["due today", "overdue"]);
});

test("nine in the morning stays nine when the clocks change", async () => {
  await ticketDue("2021-03-24", bilal); // Los Angeles moves forward on 14 March, ten days before
  assert.equal((await remindDueTickets(at("2021-03-14T15:59:00Z"))).reminded, 0);
  assert.equal((await remindDueTickets(at("2021-03-14T16:00:00Z"))).reminded, 1);
  assert.deepEqual(await told(bilal), ["due in 10 days"]);
  await ticketDue("2021-04-06", hana); // Auckland moves back on 4 April
  assert.equal((await remindDueTickets(at("2021-04-04T20:59:00Z"))).reminded, 0);
  assert.equal((await remindDueTickets(at("2021-04-04T21:00:00Z"))).reminded, 1);
  assert.deepEqual(await told(hana), ["due tomorrow"]);
});

test("nothing before 9:00, and a server that was down at 9:00 catches up the same day", async () => {
  await ticketDue("2021-03-11");
  assert.equal((await remindDueTickets(at("2021-03-10T03:59:00Z"))).reminded, 0); // 8:59
  assert.equal((await remindDueTickets(at("2021-03-10T10:00:00Z"))).reminded, 1); // 15:00
  assert.equal((await remindDueTickets(at("2021-03-10T10:00:15Z"))).reminded, 0);
  assert.equal((await remindDueTickets(at("2021-03-11T04:00:00Z"))).reminded, 1); // 9:00 sharp the next day
  assert.deepEqual(await told(asra), ["due tomorrow", "due today"]);
});

test("someone without a time zone is reminded by the server's clock", async () => {
  await ticketDue("2021-03-11", admin);
  assert.equal((await remindDueTickets(new Date(2021, 2, 10, 8, 59))).reminded, 0);
  assert.equal((await remindDueTickets(new Date(2021, 2, 10, 9, 0))).reminded, 1);
  assert.deepEqual(await told(admin), ["due tomorrow"]);
});

test("a ticket created today is not reminded about until tomorrow", async () => {
  await ticketDue("2021-03-11", asra, "2021-03-09T19:30:00Z"); // 0:30 on the 10th in Karachi, the 9th in UTC
  assert.equal((await remindDueTickets(at("2021-03-10T05:00:00Z"))).reminded, 0);
  assert.equal((await remindDueTickets(at("2021-03-11T05:00:00Z"))).reminded, 1);
  assert.deepEqual(await told(asra), ["due today"]);
});

test("only the current assignee of an open ticket is reminded", async () => {
  const now = at("2021-03-10T18:00:00Z"); // 23:00 in Karachi and 10:00 in Los Angeles, both on the 10th
  const id = await ticketDue("2021-03-11", null);
  assert.equal((await remindDueTickets(now)).reminded, 0);
  await updateTicket(admin, id, { assigneeId: asra, columnId: doneColumn });
  assert.equal((await remindDueTickets(now)).reminded, 0);
  await updateTicket(admin, id, { columnId: (await getProject(admin, projectId)).boards[0].columns[0].id }); // reopened
  assert.equal((await remindDueTickets(now)).reminded, 1);
  await updateTicket(admin, id, { assigneeId: bilal });
  assert.equal((await remindDueTickets(now)).reminded, 1);
  assert.deepEqual([await told(asra), await told(bilal)], [["due tomorrow"], ["due tomorrow"]]);
});

test("people who lost the project, left the workspace or turned reminders off hear nothing", async () => {
  const now = at("2021-03-10T05:00:00Z");
  await ticketDue("2021-03-11");
  // The services unassign people when they lose access, so the rows are removed directly here.
  await db.projectAccess.delete({ where: { projectId_userId: { projectId, userId: asra } } });
  assert.equal((await remindDueTickets(now)).reminded, 0);
  await db.projectAccess.create({ data: { projectId, userId: asra, level: "WRITE" } });
  await db.membership.delete({ where: { workspaceId_userId: { workspaceId, userId: asra } } });
  assert.equal((await remindDueTickets(now)).reminded, 0);
  await db.membership.create({ data: { workspaceId, userId: asra } });
  await db.user.update({ where: { id: asra }, data: { notifyDueDates: false } });
  assert.equal((await remindDueTickets(now)).reminded, 0);
  await db.user.update({ where: { id: asra }, data: { notifyDueDates: true } });
  assert.equal((await remindDueTickets(now)).reminded, 1);
});

test("moving the due date moves the reminders, still at most one a day", async () => {
  const id = await ticketDue("2021-03-17");
  await remindDueTickets(at("2021-03-10T05:00:00Z"));
  await updateTicket(admin, id, { dueDate: "2021-03-16" }); // six days left is a reminder day too
  assert.equal((await remindDueTickets(at("2021-03-10T06:00:00Z"))).reminded, 0);
  await updateTicket(admin, id, { dueDate: "2021-03-20" });
  assert.equal((await remindDueTickets(at("2021-03-11T05:00:00Z"))).reminded, 0); // nine days left
  assert.equal((await remindDueTickets(at("2021-03-13T05:00:00Z"))).reminded, 1);
  assert.deepEqual(await told(asra), ["due in 7 days", "due in 7 days"]);
  await updateTicket(admin, id, { dueDate: null });
  assert.equal((await remindDueTickets(at("2021-03-14T05:00:00Z"))).reminded, 0);
});

test("overlapping scheduler runs announce each reminder once", async () => {
  const announced: string[] = [];
  setRealtime({ publish: async () => {}, disconnectSession: () => {}, revokeUser: () => {}, notifyUser: async (userId, announcement) => { if (announcement) announced.push(`${userId}: ${announcement.title}`); } });
  try {
    const ids = [await ticketDue("2021-03-11"), await ticketDue("2021-03-12")];
    announced.length = 0; // assigning the tickets was announced too
    const now = at("2021-03-10T05:00:00Z");
    const runs = await Promise.all([remindDueTickets(now), remindDueTickets(now), remindDueTickets(now)]);
    assert.equal(runs.reduce((sum, run) => sum + run.reminded, 0), 2);
    assert.equal((await remindDueTickets(now)).reminded, 0);
    const keys = (await db.ticket.findMany({ where: { id: { in: ids } }, orderBy: { dueDate: "asc" } })).map(ticket => ticket.key);
    assert.deepEqual(announced.sort(), [`${asra}: ${keys[0]} · Print the menu is due tomorrow`, `${asra}: ${keys[1]} · Print the menu is due in 2 days`].sort());
  } finally { setRealtime(undefined); }
});

test("the scheduler runs the reminders", async () => {
  await ticketDue("2021-03-11");
  assert.equal((await processDueJobs(at("2021-03-10T05:00:00Z"))).dueReminders, 1);
});
