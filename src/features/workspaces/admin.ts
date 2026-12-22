import { z } from "zod";
import { db } from "../../lib/db";
import { requireWorkspace } from "../../lib/permissions";
import { extractPlainText } from "../../lib/validation";
import { parseEmailDomains } from "../../lib/join-policy";
import { audit } from "../audit/service";

export const workspaceSettingsSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  invitePolicy: z.enum(["ADMINS", "EVERYONE"]).optional(),
  allowedEmailDomains: z.array(z.string()).max(20).optional(),
  requireGoogleSignIn: z.boolean().optional(),
  // Days to keep messages (1 to 3650), or null to keep them forever.
  messageRetentionDays: z.number().int().min(1, "Keep messages for at least a day.").max(3650, "Retention can be up to 10 years.").nullable().optional(),
  legalHold: z.boolean().optional(),
  // What happens when someone closes Synk for 10 minutes with a timer running.
  timerAway: z.enum(["OFF", "ALERT", "PAUSE"]).optional(),
}).strict().refine(update => Object.values(update).some(value => value !== undefined), "Nothing to update.");

const settingsSelect = { id: true, name: true, invitePolicy: true, allowedEmailDomains: true, requireGoogleSignIn: true, messageRetentionDays: true, legalHold: true, timerAway: true } as const;

// Every member can read the name and who may invite; only admins change them. Retention and legal hold are
// shown to admins only, so a legal hold does not tip anyone off. The timer rule is about every member, so all can read it.
export async function getWorkspaceSettings(userId: string, workspaceId: string) {
  const member = await requireWorkspace(userId, workspaceId);
  const { messageRetentionDays, legalHold, ...settings } = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: settingsSelect });
  return member.role === "ADMIN" ? { ...settings, messageRetentionDays, legalHold } : settings;
}

export async function updateWorkspaceSettings(userId: string, workspaceId: string, input: unknown) {
  const update = workspaceSettingsSchema.parse(input);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const data = {
    ...(update.name !== undefined && { name: update.name }),
    ...(update.invitePolicy !== undefined && { invitePolicy: update.invitePolicy }),
    ...(update.allowedEmailDomains !== undefined && { allowedEmailDomains: parseEmailDomains(update.allowedEmailDomains) }),
    ...(update.requireGoogleSignIn !== undefined && { requireGoogleSignIn: update.requireGoogleSignIn }),
    ...(update.messageRetentionDays !== undefined && { messageRetentionDays: update.messageRetentionDays }),
    ...(update.legalHold !== undefined && { legalHold: update.legalHold }),
    ...(update.timerAway !== undefined && { timerAway: update.timerAway }),
  };
  const updated = await db.workspace.update({ where: { id: workspaceId }, data, select: settingsSelect });
  const labels = {
    name: "name", invitePolicy: "who can invite", allowedEmailDomains: "allowed email domains", requireGoogleSignIn: "Google sign-in rule",
    messageRetentionDays: update.messageRetentionDays ? `message retention to ${update.messageRetentionDays} days` : "message retention to forever",
    legalHold: update.legalHold ? "legal hold on" : "legal hold off",
    timerAway: `timers left running to ${{ OFF: "do nothing", ALERT: "alert admins", PAUSE: "alert admins and pause" }[update.timerAway ?? "OFF"]}`,
  };
  await audit({ workspaceId, actorId: userId, action: "workspace.settings", target: `Changed ${Object.keys(data).map(key => labels[key as keyof typeof labels]).join(", ")}` });
  return updated;
}

const DAY = 24 * 60 * 60 * 1000;

// Usage for admins: people, activity and tickets over the last week and month.
export async function workspaceAnalytics(userId: string, workspaceId: string, now = new Date()) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const weekAgo = new Date(now.getTime() - 7 * DAY), monthAgo = new Date(now.getTime() - 30 * DAY), fortnightAgo = new Date(now.getTime() - 13 * DAY);
  fortnightAgo.setUTCHours(0, 0, 0, 0);
  const live = { workspaceId, deletedAt: null };
  const [members, newMembers, channels, messagesWeek, messagesMonth, activeWeek, activeMonth, ticketsCreated, ticketsDone, recent] = await Promise.all([
    db.membership.count({ where: { workspaceId } }),
    db.membership.count({ where: { workspaceId, createdAt: { gte: monthAgo } } }),
    db.channel.count({ where: { workspaceId, type: { in: ["PUBLIC", "PRIVATE"] }, archivedAt: null } }),
    db.message.count({ where: { ...live, createdAt: { gte: weekAgo } } }),
    db.message.count({ where: { ...live, createdAt: { gte: monthAgo } } }),
    db.message.groupBy({ by: ["authorId"], where: { ...live, createdAt: { gte: weekAgo } } }),
    db.message.groupBy({ by: ["authorId"], where: { ...live, createdAt: { gte: monthAgo } } }),
    db.ticket.count({ where: { project: { workspaceId }, createdAt: { gte: monthAgo } } }),
    db.ticket.count({ where: { project: { workspaceId }, completedAt: { gte: monthAgo } } }),
    db.message.findMany({ where: { ...live, createdAt: { gte: fortnightAgo } }, select: { createdAt: true } }),
  ]);
  // Messages per day for the last 14 days, oldest first, so a chart can be drawn.
  const daily = Array.from({ length: 14 }, (_, index) => ({ date: new Date(fortnightAgo.getTime() + index * DAY).toISOString().slice(0, 10), messages: 0 }));
  for (const { createdAt } of recent) {
    const day = daily.find(item => item.date === createdAt.toISOString().slice(0, 10));
    if (day) day.messages += 1;
  }
  return {
    members, newMembers, channels,
    messages: { week: messagesWeek, month: messagesMonth },
    activeMembers: { week: activeWeek.length, month: activeMonth.length },
    tickets: { created: ticketsCreated, completed: ticketsDone },
    daily,
  };
}

const EXPORT_LIMIT = 50_000;

// A JSON export for admins: members, public channels and their messages, projects and tickets.
// Private channels and direct messages are left out, as in Slack's standard export.
export async function exportWorkspace(userId: string, workspaceId: string) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  await audit({ workspaceId, actorId: userId, action: "workspace.exported", target: "Downloaded the data export" });
  const [workspace, members, channels, messages, projects] = await Promise.all([
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { id: true, name: true, createdAt: true } }),
    db.membership.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" }, select: { role: true, createdAt: true, user: { select: { id: true, name: true, email: true, title: true } } } }),
    db.channel.findMany({ where: { workspaceId, type: "PUBLIC" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, description: true, topic: true, archivedAt: true, createdAt: true } }),
    db.message.findMany({
      where: { workspaceId, deletedAt: null, channel: { type: "PUBLIC" } }, orderBy: { createdAt: "asc" }, take: EXPORT_LIMIT,
      select: { id: true, channelId: true, threadRootId: true, body: true, createdAt: true, editedAt: true, author: { select: { id: true, name: true } } },
    }),
    db.project.findMany({
      where: { workspaceId }, orderBy: { createdAt: "asc" },
      select: { id: true, key: true, name: true, tickets: { orderBy: { createdAt: "asc" }, select: { key: true, title: true, description: true, priority: true, createdAt: true, completedAt: true, column: { select: { name: true } }, assignee: { select: { name: true } } } } },
    }),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    workspace,
    members: members.map(member => ({ ...member.user, role: member.role, joinedAt: member.createdAt })),
    channels,
    messages: messages.map(({ body, ...message }) => ({ ...message, text: extractPlainText(body) })),
    truncated: messages.length === EXPORT_LIMIT,
    projects: projects.map(project => ({ ...project, tickets: project.tickets.map(({ column, assignee, ...ticket }) => ({ ...ticket, status: column.name, assignee: assignee?.name ?? null })) })),
  };
}

// Retention: deletes messages older than each workspace's limit, a batch at a time, unless the workspace is on
// legal hold. Thread replies and reactions go with their message. Runs from the scheduler.
const RETENTION_BATCH = 500;

export async function applyRetention(now = new Date()) {
  const workspaces = await db.workspace.findMany({ where: { messageRetentionDays: { not: null }, legalHold: false }, select: { id: true, messageRetentionDays: true } });
  let deleted = 0;
  for (const workspace of workspaces) {
    const cutoff = new Date(now.getTime() - workspace.messageRetentionDays! * DAY);
    const old = await db.message.findMany({ where: { workspaceId: workspace.id, createdAt: { lt: cutoff } }, select: { id: true }, take: RETENTION_BATCH });
    if (!old.length) continue;
    deleted += (await db.message.deleteMany({ where: { id: { in: old.map(row => row.id) } } })).count;
  }
  return { deleted };
}

// Admin search across every message in the workspace, private channels and direct messages included, for
// investigations. Each search is written to the audit log, which every admin can read.
export async function searchAllMessages(userId: string, workspaceId: string, input: unknown) {
  const { query } = z.object({ query: z.string().trim().min(2, "Type at least 2 characters.").max(200) }).strict().parse(input);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  await audit({ workspaceId, actorId: userId, action: "messages.searched", target: `"${query}"` });
  const words = query.split(/\s+/).filter(Boolean).slice(0, 6);
  // Body is TipTap JSON, so DB "contains" also hits schema keys like "type". Keep those as candidates, then match plain text.
  const rows = await db.message.findMany({
    where: { workspaceId, AND: words.map(word => ({ body: { contains: word, mode: "insensitive" as const } })) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200,
    select: { id: true, body: true, createdAt: true, deletedAt: true, author: { select: { name: true, email: true } }, channel: { select: { name: true, type: true } } },
  });
  const lowered = words.map(word => word.toLowerCase());
  const matched = [];
  for (const row of rows) {
    const text = extractPlainText(row.body);
    if (!lowered.every(word => text.toLowerCase().includes(word))) continue;
    matched.push({
      id: row.id, text: text.slice(0, 300), at: row.createdAt.toISOString(), deleted: row.deletedAt !== null,
      author: row.author.name ?? row.author.email ?? "Member",
      place: row.channel.type === "DM" || row.channel.type === "GROUP_DM" ? "Direct message" : `#${row.channel.name}`,
    });
    if (matched.length >= 50) break;
  }
  return matched;
}
