// The Excel version of the Sprint reports page, made from the report it has already loaded.
import type { ProjectSummary } from "../../lib/ticket-types";
import type { SprintReport, VelocityEntry } from "../../lib/report-types";
import { serialDay, workbook, type Column } from "../../lib/xlsx";
import { formatDate, priorityOf } from "../tickets/ui";
import { percent } from "./calc";

const DAY_MS = 86_400_000;
const midnight = (iso: string) => new Date(`${iso}T00:00:00`);

// `today` is the reader's own date, as YYYY-MM-DD.
export function sprintWorkbook({ project, report, velocity, today }: { project: Pick<ProjectSummary, "name" | "key">; report: SprintReport; velocity: VelocityEntry[]; today: string }) {
  const { sprint, totals, burndown, tickets } = report;
  const [from, to] = [sprint.startDate, sprint.endDate].map(iso => midnight(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }));
  const daysLeft = Math.max(0, Math.round((Date.parse(sprint.endDate) - Date.parse(today)) / DAY_MS) + 1);
  const reached = burndown.filter(point => point.remaining !== null);
  // The empty second column keeps the numbers of every table in line.
  const named = (head: string): Column[] => [{ head, style: "label" }, { head: "" }];

  return workbook([{
    name: "Report", widths: [18, 46, 13, 15, 3],
    title: `Sprint report: ${sprint.name}`, subtitle: `${project.name} (${project.key}) · ${from} – ${to} · ${sprint.state[0]}${sprint.state.slice(1).toLowerCase()}`,
    tables: [
      { columns: [{ head: "Summary", style: "label" }, { head: "", style: "muted" }, { head: "", style: "stat" }, { head: "" }], rows: [
        ...(sprint.goal ? [["Goal", sprint.goal, null, null]] : []),
        ["Committed", totals.total === 1 ? "ticket" : "tickets", totals.total, null],
        ["Completed", `${percent(totals.completed, totals.total)}% of the sprint`, totals.completed, null],
        ["Remaining", totals.remaining === 1 ? "ticket to go" : "tickets to go", totals.remaining, null],
        sprint.state === "COMPLETED" ? ["Carried over", "returned to the backlog", totals.carriedOver, null]
          : sprint.state === "ACTIVE" ? ["Days left", `ends ${formatDate(sprint.endDate)}`, daysLeft, null]
            : ["Starts", "not started yet", formatDate(sprint.startDate), null],
      ] },
      { heading: "Burndown", columns: [{ head: "Day", style: "date" }, { head: "" }, { head: "Remaining", style: "count" }, { head: "Ideal", style: "decimal" }],
        rows: burndown.map(point => [serialDay(midnight(point.date)), null, point.remaining, point.ideal]),
        chart: { kind: "line", title: "Tickets left at the end of each day", series: [2, 3], alt: reached.length
          ? `Burndown chart: ${reached.at(-1)!.remaining} of ${totals.total} tickets remaining after ${reached.length} of ${burndown.length} days.`
          : `Burndown chart: the sprint has not started. Tickets planned: ${totals.total}.` } },
      { heading: "Velocity", columns: [...named("Sprint"), { head: "Completed", style: "count", total: "AVERAGE" }, { head: "Carried over", style: "count" }],
        rows: velocity.map(entry => [entry.name, null, entry.completed, entry.carriedOver]),
        chart: { kind: "column", title: "Tickets finished in each completed sprint", series: [2] } },
      { heading: "By status", columns: [...named("Status"), { head: "Tickets", style: "count", total: "SUM" }, { head: "Share of sprint", style: "percent" }],
        rows: [...report.byStatus].sort((a, b) => b.count - a.count).map(({ name, count }) => [name, null, count, percent(count, tickets.length) / 100]),
        chart: { kind: "bar", title: "Tickets by status", series: [2] } },
      { heading: "By assignee", columns: [...named("Assignee"), { head: "Tickets", style: "count", total: "SUM" }, { head: "Completed", style: "count", total: "SUM" }],
        rows: report.byAssignee.map(({ assignee, total, completed }) => [assignee ? assignee.name ?? "Member" : "Unassigned", null, total, completed]),
        chart: { kind: "bar", title: "Tickets by assignee", series: [2] } },
    ],
  }, {
    name: "Tickets", widths: [11, 60, 18, 11, 24, 17],
    tables: [{
      columns: [{ head: "Key" }, { head: "Title" }, { head: "Status" }, { head: "Priority" }, { head: "Assignee" }, { head: "Completed", style: "date" }],
      rows: tickets.map(ticket => [ticket.key, ticket.title, ticket.status, priorityOf(ticket.priority).label, ticket.assignee?.name ?? "Unassigned", ticket.completedAt && serialDay(new Date(ticket.completedAt))]),
    }],
  }]);
}
