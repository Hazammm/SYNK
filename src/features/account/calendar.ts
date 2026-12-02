import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { refreshGoogle } from "@/lib/google-drive";
import { googleDriveConfigured } from "@/lib/google-drive-helpers";
import { setStatus } from "./service";

// Google Calendar status: while an event is on someone's calendar, their status reads "In a meeting" until it ends.
// Uses their Google sign-in with read-only calendar access. Hidden until Google sign-in is configured.
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
export const MEETING = { text: "In a meeting", emoji: "📅" };
const hasScope = (scope: string | null) => (scope ?? "").split(/[\s,]+/).includes(CALENDAR_SCOPE);

const googleAccount = (userId: string) => db.account.findFirst({
  where: { userId, provider: "google" },
  select: { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true },
});

export async function getCalendarSetting(userId: string) {
  const [user, account] = await Promise.all([db.user.findUniqueOrThrow({ where: { id: userId }, select: { calendarStatus: true } }), googleAccount(userId)]);
  return { available: googleDriveConfigured(), enabled: user.calendarStatus, connected: hasScope(account?.scope ?? null) };
}

export async function setCalendarSetting(userId: string, input: unknown) {
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(input);
  if (!googleDriveConfigured()) throw new AppError(503, "Google sign-in is not set up on this server.");
  if (enabled && !hasScope((await googleAccount(userId))?.scope ?? null)) throw new AppError(409, "Connect Google Calendar first.");
  const user = await db.user.update({ where: { id: userId }, data: { calendarStatus: enabled, calendarCheckedAt: null }, select: { statusText: true } });
  if (!enabled && user.statusText === MEETING.text) await setStatus(userId, { text: "", emoji: "", expiresAt: null });
  return getCalendarSetting(userId);
}

type Busy = { start: string; end: string }[];
export type FetchBusy = (token: string, from: Date, to: Date) => Promise<Busy>;

const googleBusy: FetchBusy = async (token, from, to) => {
  const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: "primary" }] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google Calendar answered ${response.status}`);
  const body = await response.json() as { calendars?: { primary?: { busy?: Busy } } };
  return body.calendars?.primary?.busy ?? [];
};

// Run by the scheduler: checks up to 25 people who turned this on and were not checked in the last minute.
// It only replaces an empty status or its own "In a meeting", never one the person set.
export async function syncCalendarStatuses(now = new Date(), fetchBusy: FetchBusy = googleBusy) {
  if (!googleDriveConfigured()) return { updated: 0 };
  const due = await db.user.findMany({
    where: { calendarStatus: true, OR: [{ calendarCheckedAt: null }, { calendarCheckedAt: { lt: new Date(now.getTime() - 60_000) } }] },
    orderBy: { calendarCheckedAt: { sort: "asc", nulls: "first" } }, take: 25,
    select: { id: true, statusText: true, statusExpiresAt: true },
  });
  let updated = 0;
  for (const user of due) {
    await db.user.update({ where: { id: user.id }, data: { calendarCheckedAt: now } });
    try {
      const account = await googleAccount(user.id);
      if (!account?.access_token || !hasScope(account.scope)) continue;
      const expired = account.expires_at !== null && account.expires_at * 1000 < now.getTime() + 60_000;
      const token = expired ? await refreshGoogle(account) : account.access_token;
      const meeting = (await fetchBusy(token, now, new Date(now.getTime() + 60_000))).find(block => new Date(block.start) <= now && new Date(block.end) > now);
      const current = user.statusExpiresAt && user.statusExpiresAt <= now ? "" : user.statusText;
      if (meeting && (current === "" || current === MEETING.text)) {
        await setStatus(user.id, { ...MEETING, expiresAt: new Date(meeting.end).toISOString() });
        updated++;
      } else if (!meeting && current === MEETING.text) {
        await setStatus(user.id, { text: "", emoji: "", expiresAt: null });
        updated++;
      }
    } catch (error) {
      console.error(`Calendar status failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { updated };
}
