// The Excel version of the Time page: the entries on screen, with the totals and charts the page shows for them.
import type { ProjectSummary } from "../../lib/ticket-types";
import type { TimeEntry } from "../../lib/time-types";
import { serial, serialDay, workbook, type Column } from "../../lib/xlsx";
import { percent } from "../reports/calc";
import { entrySeconds, formatDuration, secondsByDay, totalsBy } from "./calc";

export function timeWorkbook({ project, days, entries, onlyMine, now }: { project: Pick<ProjectSummary, "name" | "key">; days: Date[]; entries: TimeEntry[]; onlyMine: boolean; now: Date }) {
  const perDay = secondsByDay(entries, days, now), most = Math.max(...perDay);
  const total = perDay.reduce((sum, value) => sum + value, 0);
  const tickets = new Map(entries.map(entry => [entry.ticket.id, entry.ticket]));
  const byTicket = totalsBy(entries, entry => entry.ticket.id, entry => `${entry.ticket.key} · ${entry.ticket.title}`, now);
  const byPerson = totalsBy(entries, entry => entry.user.id, entry => entry.user.name ?? "Member", now);
  // "Just me" becomes a name here, because other people read the file.
  const who = onlyMine ? byPerson[0]?.label ?? "Member" : "everyone";
  const range = `${days[0].toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${days[6].toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
  // Hours are not rounded, unlike in the CSV, so that SUM gives the page's total.
  const hours: Column = { head: "Hours", style: "hours", total: "SUM" };
  const share: Column = { head: "Share of week", style: "percent" };

  return workbook([{
    name: "Report", widths: [18, 46, 13, 15, 3],
    title: `Time report: ${project.name} (${project.key})`, subtitle: `${range} · ${onlyMine ? who : "Everyone"}'s time`,
    tables: [
      { columns: [{ head: "Summary", style: "label" }, { head: "", style: "muted" }, { head: "", style: "stat" }, { head: "" }], rows: [
        ["Logged this week", `by ${who}`, formatDuration(total), null],
        ["Entries", entries.length === 1 ? "time entry" : "time entries", entries.length, null],
        ["Tickets", "with time logged", byTicket.length, null],
        ["Busiest day", total ? formatDuration(most) : "nothing logged yet", total ? days[perDay.indexOf(most)].toLocaleDateString(undefined, { weekday: "long" }) : "—", null],
      ] },
      { heading: "Hours per day", columns: [{ head: "Day", style: "label" }, { head: "Date", style: "date" }, hours, { head: "" }],
        rows: days.map((day, index) => [day.toLocaleDateString(undefined, { weekday: "long" }), serialDay(day), perDay[index] / 3600, null]),
        chart: { kind: "column", title: "Hours per day", series: [2] } },
      { heading: "By ticket", columns: [{ head: "Ticket", style: "label" }, { head: "Title" }, hours, share],
        rows: byTicket.map(({ key, seconds }) => [tickets.get(key)!.key, tickets.get(key)!.title, seconds / 3600, percent(seconds, total) / 100]),
        chart: { kind: "bar", title: "Hours by ticket", series: [2] } },
      ...(onlyMine ? [] : [{ heading: "By person", columns: [{ head: "Person", style: "label" }, { head: "" }, hours, share] satisfies Column[],
        rows: byPerson.map(({ label, seconds }) => [label, null, seconds / 3600, percent(seconds, total) / 100]),
        chart: { kind: "bar" as const, title: "Hours by person", series: [2] } }]),
    ],
  }, {
    name: "Entries", widths: [17, 22, 10, 44, 9, 9, 10, 40],
    tables: [{
      columns: [{ head: "Date", style: "date" }, { head: "Person" }, { head: "Ticket" }, { head: "Title" }, { head: "Start", style: "time" }, { head: "End", style: "time" }, hours, { head: "Note" }],
      rows: [...entries].reverse().map(entry => [
        serialDay(new Date(entry.startedAt)), entry.user.name ?? "Member", entry.ticket.key, entry.ticket.title, serial(new Date(entry.startedAt)), entry.endedAt && serial(new Date(entry.endedAt)), entrySeconds(entry, now) / 3600,
        [!entry.endedAt && `running, counted up to ${now.toTimeString().slice(0, 5)}`, entry.note].filter(Boolean).join(" · "),
      ]),
    }],
  }]);
}
