import { db } from "../../lib/db";
import { realtime } from "../../lib/realtime";
import { createAutomaticAlerts } from "../notifications/service";

const AWAY_MS = 10 * 60_000;

// When they closed Synk, once that is ten minutes ago; null while they are here. Also null for someone not seen
// since they started the timer: their network may block live connections, so they could well be working.
function leftAt({ userId, startedAt }: { userId: string; startedAt: Date }, now: Date) {
  const since = realtime()?.offlineSince?.(userId) ?? null;
  return since !== null && since >= startedAt.getTime() && now.getTime() - since >= AWAY_MS ? new Date(since) : null;
}

// Someone closed Synk with a timer still running: tells them and the admins who can open the project, once per
// timer, unless the workspace turned this off. Run by the scheduler.
export async function alertForgottenTimers(now = new Date()) {
  if (!realtime()?.offlineSince) return { alerted: 0 };
  const running = await db.timeEntry.findMany({
    where: { endedAt: null, project: { workspace: { timerAway: { not: "OFF" } } } },
    select: { id: true, userId: true, ticketId: true, projectId: true, startedAt: true, project: { select: { workspaceId: true } } },
  });
  let alerted = 0;
  for (const entry of running) {
    if (!leftAt(entry, now)) continue;
    const onceKey = (recipientId: string) => `timer:${entry.id}:${recipientId}`;
    try {
      // The timer keeps running, so it comes up again on every tick until they are back.
      if (await db.notification.findUnique({ where: { onceKey: onceKey(entry.userId) }, select: { id: true } })) continue;
      const people = await db.membership.findMany({
        where: { workspaceId: entry.project.workspaceId, OR: [{ role: "ADMIN" }, { userId: entry.userId }], user: { projectAccess: { some: { projectId: entry.projectId } } } },
        select: { userId: true }, orderBy: { userId: "asc" }, // always the same order, so two overlapping runs cannot deadlock
      });
      const sent = await createAutomaticAlerts(people.map(({ userId: recipientId }) => ({
        recipientId, ticketId: entry.ticketId, type: "TIMER_AWAY", onceKey: onceKey(recipientId),
        ...(recipientId === entry.userId ? { detail: "is still running on" } : { actorId: entry.userId, detail: "left Synk with the timer running on" }),
      })));
      if (sent) alerted += 1;
    } catch (error) {
      console.error(`Timer alert failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { alerted };
}
