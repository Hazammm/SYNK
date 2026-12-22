import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { refreshGoogle } from "@/lib/google-drive";
import { googleDriveConfigured } from "@/lib/google-drive-helpers";

// Due dates in Google Calendar: Synk makes one calendar in the person's Google account and keeps an all-day event in
// it for each open ticket assigned to them. This scope covers only calendars Synk made, so their own events stay
// invisible to it. Hidden until Google sign-in is configured.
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
  // Turned on in another tab at the same moment: that calendar stays and this one goes.
  if (!count) await google("DELETE", `/${encodeURIComponent(id)}`).catch(() => undefined);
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

const unreachable = () => new AppError(502, "Google Calendar could not be reached. Please try again.");
type Google = (method: "POST" | "PUT" | "DELETE", path: string, body?: object) => Promise<{ status: number; body: { id?: string } | null }>;

// Google's calendars API as this person, for one run. Throws 409 when Google no longer accepts Synk's access: what they
// allowed is then forgotten, so settings offer Connect again. Any other failure may work later.
async function openGoogle(userId: string): Promise<Google> {
  const account = await googleAccount(userId);
  if (!account?.access_token) throw new AppError(409, "Connect Google Calendar first.");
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
    throw new AppError(409, "Connect Google Calendar first.");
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
      const answer = { status: response.status, body: await response.json().catch(() => null) };
      if (response.status !== 401) return answer;
      token = null;
    }
  };
}
