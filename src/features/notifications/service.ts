import type { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import { realtime } from "../../lib/realtime";
import { extractPlainText, notificationReadSchema } from "../../lib/validation";
import type { NotificationItem, NotificationType } from "../../lib/ticket-types";
import { automaticAlertText } from "../../lib/alert-text";
import { inQuietHours, localClock } from "./quiet-hours";
import { pushPublicKey, pushToUser } from "./push";
import { assertMailerConfigured, sendMissedAlertsEmail } from "../../lib/mailer";

const MAX_LISTED = 100;
const EXCERPT_LENGTH = 140;
type Database = Pick<typeof db, "user" | "notification" | "channelMember">;

const excerpt = (text: string) => text.slice(0, EXCERPT_LENGTH) + (text.length > EXCERPT_LENGTH ? "…" : "");

// Notifications are filtered by current access: losing a project or leaving a channel hides its notifications too.
const visibleTo = (userId: string) => ({
  recipientId: userId,
  OR: [
    { ticket: { project: { access: { some: { userId } }, workspace: { memberships: { some: { userId } } } } } },
    { message: { deletedAt: null, channel: { members: { some: { userId } } } } },
  ],
}) satisfies Prisma.NotificationWhereInput;

const include = {
  actor: { select: { id: true, name: true } }, comment: { select: { body: true } },
  ticket: { select: { id: true, key: true, title: true, projectId: true, boardId: true, project: { select: { workspaceId: true } } } },
  message: { select: { id: true, body: true, channelId: true, workspaceId: true, threadRootId: true, channel: { select: { name: true, type: true } } } },
} satisfies Prisma.NotificationInclude;
type Row = Prisma.NotificationGetPayload<{ include: typeof include }>;

function serialize(row: Row): NotificationItem {
  const { ticket, message } = row;
  return {
    id: row.id, type: row.type, createdAt: row.createdAt.toISOString(), read: row.readAt !== null, actor: row.actor,
    ticket: ticket && { id: ticket.id, key: ticket.key, title: ticket.title, projectId: ticket.projectId, boardId: ticket.boardId, workspaceId: ticket.project.workspaceId },
    message: message && {
      id: message.id, channelId: message.channelId, workspaceId: message.workspaceId, threadRootId: message.threadRootId,
      channelName: message.channel.name, direct: message.channel.type === "DM" || message.channel.type === "GROUP_DM",
    },
    excerpt: row.detail ?? (row.comment ? excerpt(row.comment.body) : message ? excerpt(extractPlainText(message.body)) : null),
  };
}

export async function listNotifications(userId: string): Promise<{ notifications: NotificationItem[]; unread: number }> {
  const [rows, unread] = await Promise.all([
    db.notification.findMany({ where: visibleTo(userId), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MAX_LISTED, include }),
    countUnread(userId),
  ]);
  return { unread, notifications: rows.map(serialize) };
}

export async function countUnread(userId: string) {
  return db.notification.count({ where: { ...visibleTo(userId), readAt: null } });
}

// Without `ids`, everything is marked read. Scoping by recipient means other people's IDs are simply ignored.
export async function markNotificationsRead(userId: string, input: unknown) {
  const { ids } = notificationReadSchema.parse(input);
  const { count } = await db.notification.updateMany({ where: { recipientId: userId, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } });
  return { updated: count };
}

type Recipient = { recipientId: string; type: NotificationType };
const PREFERENCE = {
  TICKET_ASSIGNED: "notifyAssigned", TICKET_COMMENT: "notifyComments", TICKET_MENTION: "notifyMentions",
  CHAT_MENTION: "notifyMentions", CHAT_REPLY: "notifyReplies", CHAT_REACTION: "notifyReactions",
  // Keyword alerts are opt-in through the word list, and follow the mentions switch.
  CHAT_KEYWORD: "notifyMentions",
  TICKET_DUE: "notifyDueDates",
  // Decided by the workspace's own setting, not by each person.
  TIMER_AWAY: null,
} as const;

// Drops the notifications people have turned off in their settings.
export async function wantedNotifications<Entry extends Recipient>(database: Pick<typeof db, "user">, entries: Entry[]): Promise<Entry[]> {
  if (!entries.length) return entries;
  const people = await database.user.findMany({
    where: { id: { in: [...new Set(entries.map(entry => entry.recipientId))] } },
    select: { id: true, notifyAssigned: true, notifyComments: true, notifyMentions: true, notifyReplies: true, notifyReactions: true, notifyDueDates: true },
  });
  const byId = new Map(people.map(person => [person.id, person]));
  return entries.filter(entry => {
    const preference = PREFERENCE[entry.type];
    return preference === null || (byId.get(entry.recipientId)?.[preference] ?? false);
  });
}

export type AutomaticAlert = { recipientId: string; actorId?: string; ticketId: string; type: "TICKET_DUE" | "TIMER_AWAY"; detail: string; onceKey: string };

// Alerts from the scheduler rather than from a person: due dates, and timers left running. The scheduler may ask
// for the same alert on every tick; `onceKey` means each is stored, and announced, only the first time.
export async function createAutomaticAlerts(entries: AutomaticAlert[]): Promise<number> {
  const wanted = await wantedNotifications(db, entries);
  if (!wanted.length) return 0;
  const rows = await db.notification.createManyAndReturn({ data: wanted, skipDuplicates: true, select: { id: true } });
  await announceNotifications(rows.map(row => row.id));
  return rows.length;
}

export type ChatNotification = { recipientId: string; actorId: string; messageId: string; type: "CHAT_MENTION" | "CHAT_REPLY" | "CHAT_REACTION" | "CHAT_KEYWORD" };

// Stores chat alerts for the people who want them. A muted channel only alerts on direct mentions.
export async function createChatNotifications(database: Database, channelId: string, entries: ChatNotification[]): Promise<string[]> {
  const unique = [...new Map(entries.filter(entry => entry.recipientId !== entry.actorId).map(entry => [`${entry.recipientId}:${entry.type}`, entry])).values()];
  if (!unique.length) return [];
  const muted = new Set((await database.channelMember.findMany({
    where: { channelId, muted: true, userId: { in: unique.map(entry => entry.recipientId) } }, select: { userId: true },
  })).map(row => row.userId));
  const wanted = await wantedNotifications(database, unique.filter(entry => entry.type === "CHAT_MENTION" || !muted.has(entry.recipientId)));
  if (!wanted.length) return [];
  const rows = await database.notification.createManyAndReturn({ data: wanted, select: { id: true } });
  return rows.map(row => row.id);
}

export type Announcement = { title: string; body: string; url: string };

function announcementOf(item: NotificationItem): Announcement {
  const who = item.actor?.name ?? "Someone";
  if (item.ticket) {
    const automatic = automaticAlertText(item);
    const verb = { TICKET_ASSIGNED: "assigned you", TICKET_MENTION: "mentioned you on", TICKET_COMMENT: "commented on" }[item.type as "TICKET_ASSIGNED"] ?? "updated";
    return {
      title: automatic ?? `${who} ${verb} ${item.ticket.key}`, body: automatic ? "" : item.excerpt ?? item.ticket.title,
      url: `/w/${item.ticket.workspaceId}/board?projectId=${item.ticket.projectId}&boardId=${item.ticket.boardId}&ticket=${item.ticket.id}`,
    };
  }
  const message = item.message!;
  const where = message.direct ? "a direct message" : `#${message.channelName}`;
  const verb = item.type === "CHAT_REPLY" ? `replied to a thread in ${where}` : item.type === "CHAT_REACTION" ? `reacted to your message in ${where}`
    : item.type === "CHAT_KEYWORD" ? `posted a word you follow in ${where}` : message.direct ? "sent you a message" : `mentioned you in ${where}`;
  return { title: `${who} ${verb}`, body: item.excerpt ?? "", url: `/w/${message.workspaceId}/chat/${message.channelId}?message=${message.id}` };
}

// Tells the recipients' open tabs (and, with web push, their browsers) about new alerts, after the change is
// saved. People who paused alerts, or are in their quiet hours, get the alert in their list, but no pop-up.
export async function announceNotifications(ids: string[]) {
  const live = realtime();
  if ((!live?.notifyUser && !pushPublicKey()) || !ids.length) return;
  const rows = await db.notification.findMany({
    where: { id: { in: ids } },
    include: { ...include, recipient: { select: { notificationsPausedUntil: true, quietFrom: true, quietTo: true, timezone: true } } },
  });
  const now = new Date();
  await Promise.allSettled(rows.map(row => {
    const { notificationsPausedUntil, quietFrom, quietTo, timezone } = row.recipient;
    const paused = (notificationsPausedUntil?.getTime() ?? 0) > now.getTime() || inQuietHours(now, quietFrom, quietTo, timezone);
    const announcement = paused ? null : announcementOf(serialize(row));
    if (announcement) void pushToUser(row.recipientId, announcement).catch(() => undefined);
    return live?.notifyUser?.(row.recipientId, announcement);
  }));
}

// "You missed" emails: chat mentions, direct messages and due date reminders still unread MISSED_EMAIL_MINUTES
// (default 10) after they arrived. One email per person per run lists them all, and each alert is emailed at most
// once. Alerts older than two days, in channels or on tickets that are no longer theirs, or arriving while they are
// paused or in quiet hours wait (or lapse) instead. Runs from the scheduler; does nothing until email delivery is
// configured.
const missedDelay = () => (Number(process.env.MISSED_EMAIL_MINUTES) || 10) * 60_000;
const TWO_DAYS = 2 * 24 * 60 * 60_000;

export async function emailMissedAlerts(now = new Date(), send = sendMissedAlertsEmail) {
  try { assertMailerConfigured(); } catch { return { emailed: 0 }; }
  const waiting = {
    readAt: null, emailedAt: null,
    OR: [{ type: "CHAT_MENTION", message: { deletedAt: null } }, { type: "TICKET_DUE", ticket: { column: { isDone: false } } }],
  } satisfies Prisma.NotificationWhereInput;
  const due = await db.notification.findMany({
    where: {
      ...waiting,
      createdAt: { lt: new Date(now.getTime() - missedDelay()), gt: new Date(now.getTime() - TWO_DAYS) },
      recipient: { emailMissed: true, email: { not: null } },
    },
    include: { ...include, recipient: { select: { id: true, name: true, email: true, notificationsPausedUntil: true, quietFrom: true, quietTo: true, timezone: true } } },
    orderBy: { createdAt: "asc" }, take: 200,
  });
  let emailed = 0;
  for (const recipientId of new Set(due.map(row => row.recipientId))) {
    const rows = due.filter(row => row.recipientId === recipientId);
    const person = rows[0].recipient;
    if ((person.notificationsPausedUntil?.getTime() ?? 0) > now.getTime() || inQuietHours(now, person.quietFrom, person.quietTo, person.timezone)) continue;
    // A reminder says how many days are left, so it is only true on the day it was made.
    const today = localClock(now, person.timezone).day;
    const current = rows.filter(row => row.type !== "TICKET_DUE" || localClock(row.createdAt, person.timezone).day === today);
    // Claim the alerts still worth emailing first, so two overlapping runs never email the same one.
    const claimed = new Set((await db.notification.updateManyAndReturn({
      where: { AND: [waiting, visibleTo(recipientId), { id: { in: current.map(row => row.id) } }, { OR: [{ ticketId: null }, { ticket: { assigneeId: recipientId } }] }] },
      data: { emailedAt: now }, select: { id: true },
    })).map(row => row.id));
    if (!claimed.size) continue;
    try {
      await send({ email: person.email!, name: person.name ?? "there", alerts: current.filter(row => claimed.has(row.id)).map(row => {
        const item = announcementOf(serialize(row));
        return { title: item.title, excerpt: item.body, url: item.url };
      }) });
      emailed += 1;
    } catch (error) {
      console.error(`Missed-alert email failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { emailed };
}
