import { db } from "../../lib/db";
import { localClock } from "../notifications/quiet-hours";
import { createAutomaticAlerts, type AutomaticAlert } from "../notifications/service";
import { isoDate } from "../projects/service";

const DAY_MS = 86_400_000;
const MORNING = 9 * 60;
// Days left when people are reminded: two weeks, ten days and a week ahead, then daily, and once when it is overdue.
const REMINDER_DAYS = [14, 10, 7, 6, 5, 4, 3, 2, 1, 0, -1];
const words = (daysLeft: number) => daysLeft < 0 ? "overdue" : daysLeft === 0 ? "due today" : daysLeft === 1 ? "due tomorrow" : `due in ${daysLeft} days`;

// Reminds people about their own open tickets, from 9:00 in their time zone; if the server was down at 9:00, as
// soon as it is back that day. Run by the scheduler.
export async function remindDueTickets(now = new Date()) {
  const today = Date.parse(isoDate(now));
  const tickets = await db.ticket.findMany({
    where: {
      // A day wider at both ends: where the person is, it can still be yesterday or already be tomorrow.
      dueDate: { gte: new Date(today - 2 * DAY_MS), lte: new Date(today + 15 * DAY_MS) },
      column: { isDone: false }, assignee: { notifyDueDates: true },
    },
    select: {
      id: true, dueDate: true, createdAt: true, projectId: true, project: { select: { workspaceId: true } },
      assignee: { select: { id: true, timezone: true, projectAccess: { select: { projectId: true } }, memberships: { select: { workspaceId: true } } } },
    },
    orderBy: { id: "asc" }, // always the same order, so two overlapping runs cannot deadlock
  });
  const alerts = tickets.flatMap(({ id, dueDate, createdAt, projectId, project, assignee }): AutomaticAlert[] => {
    const { id: recipientId, timezone, projectAccess, memberships } = assignee!;
    const { day, minutes } = localClock(now, timezone);
    // Calendar days rather than instants: a due date is stored as midnight UTC for everyone.
    const daysLeft = (dueDate!.getTime() - Date.parse(day)) / DAY_MS;
    if (minutes < MORNING || !REMINDER_DAYS.includes(daysLeft)) return [];
    if (localClock(createdAt, timezone).day === day) return []; // they were told about it when it was created
    // An alert must not reveal a ticket to someone who can no longer open it.
    if (!projectAccess.some(access => access.projectId === projectId) || !memberships.some(member => member.workspaceId === project.workspaceId)) return [];
    return [{ recipientId, ticketId: id, type: "TICKET_DUE", detail: words(daysLeft), onceKey: `due:${id}:${recipientId}:${day}` }];
  });
  // The scheduler asks all day long; look up what has gone out rather than trying to store it again.
  const sent = new Set((await db.notification.findMany({ where: { onceKey: { in: alerts.map(alert => alert.onceKey) } }, select: { onceKey: true } })).map(row => row.onceKey));
  return { reminded: await createAutomaticAlerts(alerts.filter(alert => !sent.has(alert.onceKey))) };
}
