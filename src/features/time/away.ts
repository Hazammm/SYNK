import { db } from "../../lib/db";
import { realtime } from "../../lib/realtime";
import { createAutomaticAlerts } from "../notifications/service";
import { endFor, lockUser } from "./service";

const AWAY_MS = 10 * 60_000;
type Timer = { id: string; userId: string; startedAt: Date };

// When they closed Synk, once that is ten minutes ago; null while they are here. Also null for someone not seen
// since they started the timer: their network may block live connections, so they could well be working.
function leftAt({ userId, startedAt }: Timer, now: Date) {
  const since = realtime()?.offlineSince?.(userId) ?? null;
  return since !== null && since >= startedAt.getTime() && now.getTime() - since >= AWAY_MS ? new Date(since) : null;
}

// Stops this timer at the moment they left, unless it was stopped or they came back while we waited for the lock.
const pauseTimer = (entry: Timer, now: Date) => db.$transaction(async tx => {
  await lockUser(tx, entry.userId);
  const left = leftAt(entry, now);
  if (!left) return false;
  const { count } = await tx.timeEntry.updateMany({ where: { id: entry.id, endedAt: null }, data: { endedAt: endFor(entry.startedAt, left) } });
  return count > 0;
});

// Someone closed Synk with a timer still running: tells them and the admins who can open the project, once per
// timer, after pausing it if the workspace wants that. Does nothing where this is off. Run by the scheduler.
export async function alertForgottenTimers(now = new Date()) {
  if (!realtime()?.offlineSince) return { alerted: 0 };
  const running = await db.timeEntry.findMany({
    where: { endedAt: null, project: { workspace: { timerAway: { not: "OFF" } } } },
    select: { id: true, userId: true, ticketId: true, projectId: true, startedAt: true, project: { select: { workspaceId: true, workspace: { select: { timerAway: true } } } } },
  });
  let alerted = 0;
  for (const entry of running) {
    if (!leftAt(entry, now)) continue;
    const paused = entry.project.workspace.timerAway === "PAUSE";
    const onceKey = (recipientId: string) => `timer:${entry.id}:${recipientId}`;
    try {
      // A timer left running comes up again on every tick until they are back.
      if (!paused && await db.notification.findUnique({ where: { onceKey: onceKey(entry.userId) }, select: { id: true } })) continue;
      const people = await db.membership.findMany({
        where: { workspaceId: entry.project.workspaceId, OR: [{ role: "ADMIN" }, { userId: entry.userId }], user: { projectAccess: { some: { projectId: entry.projectId } } } },
        select: { userId: true }, orderBy: { userId: "asc" }, // always the same order, so two overlapping runs cannot deadlock
      });
      if (paused && !await pauseTimer(entry, now)) continue;
      const sent = await createAutomaticAlerts(people.map(({ userId: recipientId }) => ({
        recipientId, ticketId: entry.ticketId, type: "TIMER_AWAY", onceKey: onceKey(recipientId),
        ...(recipientId === entry.userId
          ? { detail: paused ? "was paused on" : "is still running on" }
          : { actorId: entry.userId, detail: paused ? "left Synk, so the timer was paused on" : "left Synk with the timer running on" }),
      })));
      if (sent) alerted += 1;
    } catch (error) {
      console.error(`Timer alert failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { alerted };
}
