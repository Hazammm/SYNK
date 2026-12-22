import { deliverDueScheduled } from "./service";
import { deliverDueReminders } from "../reminders/service";
import { remindDueTickets } from "../tickets/due-reminders";
import { alertForgottenTimers } from "../time/away";
import { emailMissedAlerts } from "../notifications/service";
import { applyRetention } from "../workspaces/admin";
import { syncCalendarStatuses } from "../account/calendar";
import { syncDueCalendars } from "../account/due-calendar";

export async function processDueJobs(now = new Date()) {
  const [scheduled, reminders, missed, retention, calendar, due, away, dueCalendars] = await Promise.all([
    deliverDueScheduled(now),
    deliverDueReminders(now),
    emailMissedAlerts(now),
    applyRetention(now),
    syncCalendarStatuses(now),
    remindDueTickets(now),
    alertForgottenTimers(now),
    syncDueCalendars(now),
  ]);
  return { scheduled: scheduled.delivered, reminders: reminders.fired, missedEmails: missed.emailed, retentionDeleted: retention.deleted, calendarStatuses: calendar.updated, dueReminders: due.reminded, awayTimers: away.alerted, dueCalendars: dueCalendars.synced };
}

export function startScheduler(intervalMs = 15_000) {
  const tick = () => {
    // One line per failed tick: a database outage would otherwise print a full stack every 15 seconds.
    void processDueJobs().catch(error => console.error(`Scheduler tick failed: ${error instanceof Error ? error.message.trim().split("\n").pop() : String(error)}`));
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
