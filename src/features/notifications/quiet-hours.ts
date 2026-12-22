// Quiet hours: a daily window, in the person's own time zone, when alerts are kept but do not pop up.
// A window can cross midnight (22:00 to 08:00).

// "22:30" as minutes after midnight, or null for anything that is not a valid 24-hour time.
export function parseClock(value: string): number | null {
  const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export const formatClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const clocks = new Map<string, Intl.DateTimeFormat>();

// The calendar day ("2026-12-22") and minutes after midnight at `now` in a time zone; the server's zone if it is
// empty or unknown. Formatters are slow to make and the scheduler asks for many people at once, so they are kept.
export function localClock(now: Date, timeZone: string) {
  let clock = clocks.get(timeZone);
  if (!clock) {
    const make = (zone?: string) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    try { clock = make(timeZone || undefined); } catch { clock = make(); }
    clocks.set(timeZone, clock);
  }
  const { year, month, day, hour, minute } = Object.fromEntries(clock.formatToParts(now).map(part => [part.type, part.value]));
  return { day: `${year}-${month}-${day}`, minutes: Number(hour) * 60 + Number(minute) };
}

export function inQuietHours(now: Date, from: number | null, to: number | null, timeZone: string): boolean {
  if (from === null || to === null || from === to) return false;
  const { minutes } = localClock(now, timeZone);
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}
