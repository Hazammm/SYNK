// Quiet hours: a daily window, in the person's own time zone, when alerts are kept but do not pop up.
// A window can cross midnight (22:00 to 08:00).

// "22:30" as minutes after midnight, or null for anything that is not a valid 24-hour time.
export function parseClock(value: string): number | null {
  const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export const formatClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// Minutes after midnight at `now` in a time zone; the server's zone if it is empty or unknown.
function localMinutes(now: Date, timeZone: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timeZone || undefined, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    return Number(parts.find(part => part.type === "hour")!.value) * 60 + Number(parts.find(part => part.type === "minute")!.value);
  } catch {
    return now.getHours() * 60 + now.getMinutes();
  }
}

export function inQuietHours(now: Date, from: number | null, to: number | null, timeZone: string): boolean {
  if (from === null || to === null || from === to) return false;
  const minutes = localMinutes(now, timeZone);
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}
