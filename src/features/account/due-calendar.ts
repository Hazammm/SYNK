import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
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
