import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { refreshGoogle } from "@/lib/google-drive";
import { googleDriveConfigured } from "@/lib/google-drive-helpers";
import { siteUrl } from "@/lib/site";
import { isoDate } from "../projects/service";

// Due dates in Google Calendar: Synk makes one calendar in the person's Google account and keeps an all-day event in
// it for each open ticket assigned to them. The scope covers only calendars Synk made, so it cannot see their other
// events. Hidden until Google sign-in is configured.
export const DUE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

// The person's Google account, once they have allowed Synk to make a calendar.
const googleAccount = (userId: string) => db.account.findFirst({
  where: { userId, provider: "google", scope: { contains: DUE_CALENDAR_SCOPE } },
  select: { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true },
});

// Open tickets assigned to this person, in projects they can still open.
const openTickets = (userId: string) => ({
  assigneeId: userId, column: { isDone: false },
  project: { access: { some: { userId } }, workspace: { memberships: { some: { userId } } } },
}) satisfies Prisma.TicketWhereInput;

// Today where the person is, as YYYY-MM-DD; the server's day if they have not set a time zone.
const todayIn = (timezone: string, now: Date) => now.toLocaleDateString("en-CA", { timeZone: timezone || undefined });

// `ask` is true until they answer the popup, and only while it would put something on their calendar.
export async function getDueCalendar(userId: string) {
  const [user, account] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { dueCalendarId: true, dueCalendarAskedAt: true, timezone: true } }),
    googleAccount(userId),
  ]);
  const available = googleDriveConfigured(), enabled = user.dueCalendarId !== null;
  const ask = available && !enabled && !user.dueCalendarAskedAt && await db.ticket.findFirst({
    where: { ...openTickets(userId), dueDate: { gte: new Date(todayIn(user.timezone, new Date())) } }, select: { id: true },
  }) !== null;
  return { available, connected: account !== null, enabled, ask };
}

const changeSchema = z.union([z.object({ enabled: z.boolean() }).strict(), z.object({ dismissed: z.literal(true) }).strict()]);

export async function setDueCalendar(userId: string, input: unknown) {
  const change = changeSchema.parse(input);
  if ("dismissed" in change) await db.user.update({ where: { id: userId }, data: { dueCalendarAskedAt: new Date() } });
  else if (change.enabled) await turnOn(userId);
  else await turnOff(userId);
  return getDueCalendar(userId);
}

async function turnOn(userId: string) {
  if (!googleDriveConfigured()) throw new AppError(503, "Google sign-in is not set up on this server.");
  const { dueCalendarId, timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { dueCalendarId: true, timezone: true } });
  if (dueCalendarId) return;
  const google = await openGoogle(userId);
  const created = await google("POST", "", { summary: "Synk due dates", ...(timezone && { timeZone: timezone }) });
  const id = created.body?.id;
  if (!id) {
    console.error(`Due date calendar was not created: Google answered ${created.status}`);
    throw unreachable();
  }
  const now = new Date();
  const { count } = await db.user.updateMany({ where: { id: userId, dueCalendarId: null }, data: { dueCalendarId: id, dueCalendarSyncedAt: now, dueCalendarAskedAt: now } });
  if (count) await syncPerson({ id: userId, dueCalendarId: id, timezone }, now);
  // Turned on in another tab at the same moment: that calendar stays and this one goes.
  else await google("DELETE", `/${encodeURIComponent(id)}`).catch(() => undefined);
}

async function turnOff(userId: string) {
  const { dueCalendarId } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { dueCalendarId: true } });
  if (!dueCalendarId) return;
  // Removing the calendar removes its events. If Google cannot be reached it is still off here, and they can remove it there.
  await openGoogle(userId).then(google => google("DELETE", `/${encodeURIComponent(dueCalendarId)}`)).catch(() => undefined);
  await forgetCalendar(userId, dueCalendarId);
}

// Only while it is still their calendar: they may have turned it off and on again in the meantime.
const forgetCalendar = (userId: string, dueCalendarId: string) => db.$transaction(async tx => {
  const { count } = await tx.user.updateMany({ where: { id: userId, dueCalendarId }, data: { dueCalendarId: null, dueCalendarSyncedAt: null } });
  if (count) await tx.dueDateEvent.deleteMany({ where: { userId } });
});

const notConnected = () => new AppError(409, "Connect Google Calendar first.");
const unreachable = () => new AppError(502, "Google Calendar could not be reached. Please try again.");
type Google = (method: "POST" | "PUT" | "DELETE", path: string, body?: object) => Promise<{ ok: boolean; status: number; body: { id?: string } | null }>;

// Google's calendars API as this person, for one run. Throws 409 when Google no longer accepts Synk's access: what they
// allowed is then forgotten, so settings offer Connect again. Any other failure may work later.
async function openGoogle(userId: string): Promise<Google> {
  const account = await googleAccount(userId);
  if (!account?.access_token) throw notConnected();
  let token = account.expires_at !== null && account.expires_at * 1000 < Date.now() + 60_000 ? null : account.access_token;
  let refreshed = false;
  const refresh = async () => {
    const fresh = refreshed ? null : await refreshGoogle(account).catch((error: unknown) => {
      if (error instanceof AppError && error.status === 409) return null;
      throw error;
    });
    refreshed = true;
    if (fresh) return fresh;
    // The refresh token is compared in case they have connected again since this run began.
    await db.account.updateMany({ where: { id: account.id, refresh_token: account.refresh_token }, data: { scope: account.scope!.replace(DUE_CALENDAR_SCOPE, "") } });
    throw notConnected();
  };
  // Every run ends within a minute, before the scheduler may start this person's next one.
  const deadline = AbortSignal.timeout(45_000);
  return async (method, path, body) => {
    while (true) {
      token ??= await refresh();
      const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body),
        signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
      }).catch(() => { throw unreachable(); });
      const answer = { ok: response.ok, status: response.status, body: await response.json().catch(() => null) };
      if (response.status !== 401) return answer;
      token = null;
    }
  };
}

const ticketFields = { id: true, key: true, title: true, dueDate: true, projectId: true, boardId: true, project: { select: { workspaceId: true } } } satisfies Prisma.TicketSelect;
// Minutes before the due date begins: at 9:00 fourteen, seven, three and one day before, and at 18:00 the evening before.
// Google cannot remind later than midnight for an all-day event; Synk's own reminder covers the morning itself.
const REMINDERS = [19620, 9540, 3780, 900, 360].map(minutes => ({ method: "popup", minutes }));

function eventFor(ticket: Prisma.TicketGetPayload<{ select: typeof ticketFields }>) {
  const url = new URL(`/w/${ticket.project.workspaceId}/board?projectId=${ticket.projectId}&boardId=${ticket.boardId}&ticket=${ticket.id}`, siteUrl).toString();
  return {
    summary: `Due: ${ticket.key} · ${ticket.title}`, description: `Open in Synk: ${url}`, source: { title: "Synk", url },
    // Google does not count the end date as part of the event.
    start: { date: isoDate(ticket.dueDate!) }, end: { date: isoDate(new Date(ticket.dueDate!.getTime() + 24 * 60 * 60_000)) },
    // "confirmed" brings back an event that was deleted in Google.
    status: "confirmed", transparency: "transparent", reminders: { useDefault: false, overrides: REMINDERS },
  };
}
const sentOf = (event: ReturnType<typeof eventFor>) => `${event.start.date} ${event.summary}`;

type Person = { id: string; dueCalendarId: string | null; timezone: string };
// Per person and run. Most changes take one call to Google.
const MAX_CHANGES = 50;

// Makes one person's calendar match their tickets. Each change is recorded once Google has it, so the next run carries
// on where a failed one stopped.
async function syncEvents({ id: userId, dueCalendarId, timezone }: Person, now: Date) {
  const [rows, tickets] = await Promise.all([
    db.dueDateEvent.findMany({ where: { userId } }),
    db.ticket.findMany({ where: { ...openTickets(userId), dueDate: { not: null } }, select: ticketFields, orderBy: { dueDate: "asc" } }),
  ]);
  const today = todayIn(timezone, now), rowOf = new Map(rows.map(row => [row.ticketId, row]));
  // An overdue ticket is not added, but one that is already there stays until it is done.
  const events = new Map(tickets.filter(ticket => isoDate(ticket.dueDate!) >= today || rowOf.has(ticket.id)).map(ticket => [ticket.id, eventFor(ticket)]));
  const removed = rows.filter(row => !events.has(row.ticketId)).slice(0, MAX_CHANGES);
  const changed = [...events].filter(([ticketId, event]) => rowOf.get(ticketId)?.sent !== sentOf(event)).slice(0, MAX_CHANGES - removed.length);
  if (!removed.length && !changed.length) return;

  const google = await openGoogle(userId), path = `/${encodeURIComponent(dueCalendarId!)}/events`;
  for (const { eventId } of removed) {
    const { ok, status } = await google("DELETE", `${path}/${eventId}`);
    if (!ok && status !== 404 && status !== 410) throw new Error(`Google Calendar answered ${status}`);
    await db.dueDateEvent.deleteMany({ where: { eventId } });
  }
  for (const [ticketId, event] of changed) {
    // The id is stored before the first attempt, so trying again after a crash finds the same event.
    const { eventId, sent } = rowOf.get(ticketId) ?? await db.dueDateEvent.create({ data: { userId, ticketId, eventId: randomUUID().replaceAll("-", "") } });
    const insert = () => google("POST", path, { id: eventId, ...event });
    const replace = () => google("PUT", `${path}/${eventId}`, event);
    let answer = sent ? await replace() : await insert();
    if (sent && answer.status === 404) answer = await insert();
    if (answer.status === 409) answer = await replace();
    if (answer.status === 404) throw new AppError(409, "The calendar was deleted in Google.");
    // Google does not take this event, such as a date it cannot show. Asking again would not help until the ticket changes.
    if (answer.status === 400) console.error(`Google Calendar refused the due date of ticket ${ticketId}`);
    else if (!answer.ok) throw new Error(`Google Calendar answered ${answer.status}`);
    // Recorded only while this is still their calendar: they may have turned it off, and on again with a new one.
    await db.dueDateEvent.updateMany({ where: { eventId, user: { dueCalendarId } }, data: { sent: sentOf(event) } });
  }
}

// Whether it went through. When the calendar or Synk's access is gone it turns off, so settings offer it again.
async function syncPerson(person: Person, now: Date) {
  try {
    await syncEvents(person, now);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.status === 409) await forgetCalendar(person.id, person.dueCalendarId!);
    else console.error(`Due date calendar failed: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

// Run by the scheduler, for up to 25 people whose calendar was not checked in the last minute.
export async function syncDueCalendars(now = new Date()) {
  if (!googleDriveConfigured()) return { synced: 0 };
  const due = await db.user.findMany({
    where: { dueCalendarId: { not: null }, OR: [{ dueCalendarSyncedAt: null }, { dueCalendarSyncedAt: { lt: new Date(now.getTime() - 60_000) } }] },
    orderBy: { dueCalendarSyncedAt: { sort: "asc", nulls: "first" } }, take: 25,
    select: { id: true, dueCalendarId: true, dueCalendarSyncedAt: true, timezone: true },
  });
  // Side by side, so a slow one neither holds up the rest nor outlasts the minute it is claimed for.
  const results = await Promise.all(due.map(async person => {
    // Claimed by comparing, so two runs that overlap never sync the same person at once.
    const { count } = await db.user.updateMany({ where: { id: person.id, dueCalendarId: person.dueCalendarId, dueCalendarSyncedAt: person.dueCalendarSyncedAt }, data: { dueCalendarSyncedAt: now } });
    return count > 0 && await syncPerson(person, now);
  }));
  return { synced: results.filter(Boolean).length };
}
