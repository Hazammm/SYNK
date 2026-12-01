import { z } from "zod";
import { db } from "../../lib/db";
import { AppError } from "../../lib/errors";
import { requireChannel, requireProject, requireWorkspace } from "../../lib/permissions";
import { extractPlainText, idSchema } from "../../lib/validation";
import type { ChatMessage } from "../../lib/chat-types";
import { audit } from "../audit/service";
import { sendMessage } from "../chat/service";
import { createTicket } from "../tickets/service";
import { matchKeyword } from "../notifications/keywords";

// "When a message in #channel contains <keyword>, post a message in #target" or "create a ticket on <board>".
// Workspace admins manage rules. Each rule runs as the admin who made it, so their own permission checks apply.
const ruleSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("POST_MESSAGE"), name: z.string().trim().min(1).max(60), channelId: idSchema, keyword: z.string().trim().min(2).max(40),
    targetChannelId: idSchema, text: z.string().trim().min(1, "Write the message to post.").max(1000),
  }).strict(),
  z.object({
    action: z.literal("CREATE_TICKET"), name: z.string().trim().min(1).max(60), channelId: idSchema, keyword: z.string().trim().min(2).max(40),
    boardId: idSchema,
  }).strict(),
]);

export type WorkflowItem = { id: string; name: string; enabled: boolean; summary: string; lastRunAt: string | null };

export async function createRule(userId: string, workspaceId: string, input: unknown) {
  const rule = ruleSchema.parse(input);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const channel = await requireChannel(userId, rule.channelId);
  if (channel.workspaceId !== workspaceId) throw new AppError(404, "Channel not found.");
  if (rule.action === "POST_MESSAGE") {
    const target = await requireChannel(userId, rule.targetChannelId);
    if (target.workspaceId !== workspaceId) throw new AppError(404, "Channel not found.");
  } else {
    const board = await db.board.findUnique({ where: { id: rule.boardId }, select: { projectId: true, project: { select: { workspaceId: true } } } });
    if (!board || board.project.workspaceId !== workspaceId) throw new AppError(404, "Board not found.");
    await requireProject(userId, board.projectId, "ticket:write");
  }
  const row = await db.workflowRule.create({
    data: {
      workspaceId, name: rule.name, channelId: rule.channelId, keyword: rule.keyword.toLowerCase(), action: rule.action, createdById: userId,
      ...(rule.action === "POST_MESSAGE" ? { targetChannelId: rule.targetChannelId, text: rule.text } : { boardId: rule.boardId }),
    },
  });
  await audit({ workspaceId, actorId: userId, action: "workflow.created", target: `"${rule.name}" in #${channel.name}` });
  return { rule: { id: row.id } };
}

export async function listRules(userId: string, workspaceId: string): Promise<WorkflowItem[]> {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const rows = await db.workflowRule.findMany({
    where: { workspaceId }, orderBy: { createdAt: "asc" },
    include: { channel: { select: { name: true } }, targetChannel: { select: { name: true } } },
  });
  const boards = new Map((await db.board.findMany({ where: { id: { in: rows.flatMap(row => row.boardId ? [row.boardId] : []) } }, select: { id: true, name: true, project: { select: { name: true } } } })).map(board => [board.id, `${board.project.name} · ${board.name}`]));
  return rows.map(row => ({
    id: row.id, name: row.name, enabled: row.enabled, lastRunAt: row.lastRunAt?.toISOString() ?? null,
    summary: `When a message in #${row.channel.name} says "${row.keyword}", ${row.action === "POST_MESSAGE" ? `post in #${row.targetChannel?.name ?? "a channel"}` : `create a ticket on ${boards.get(row.boardId ?? "") ?? "a board"}`}`,
  }));
}

export async function setRuleEnabled(userId: string, workspaceId: string, ruleId: string, input: unknown) {
  idSchema.parse(ruleId);
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(input);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const { count } = await db.workflowRule.updateMany({ where: { id: ruleId, workspaceId }, data: { enabled } });
  if (!count) throw new AppError(404, "Rule not found.");
  return { enabled };
}

export async function deleteRule(userId: string, workspaceId: string, ruleId: string) {
  idSchema.parse(ruleId);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const row = await db.workflowRule.findFirst({ where: { id: ruleId, workspaceId }, select: { name: true } });
  if (!row) throw new AppError(404, "Rule not found.");
  await db.workflowRule.delete({ where: { id: ruleId } });
  await audit({ workspaceId, actorId: userId, action: "workflow.deleted", target: `"${row.name}"` });
  return { removed: true };
}

// Fills {author} and {text} in a rule's message.
export const fillTemplate = (template: string, values: { author: string; text: string }) =>
  template.replace(/\{author\}/g, values.author).replace(/\{text\}/g, values.text);

// Runs the rules for a new top-level message. Messages posted by apps and workflows never trigger rules, so
// rules cannot set each other off. A rule whose creator lost access fails quietly. Never throws.
export async function runWorkflows(message: ChatMessage) {
  if (message.viaApp || message.threadRootId) return;
  const rules = await db.workflowRule.findMany({ where: { channelId: message.channelId, enabled: true } });
  const text = extractPlainText(message.body);
  for (const rule of rules) {
    if (!matchKeyword(text, [rule.keyword])) continue;
    try {
      if (rule.action === "POST_MESSAGE" && rule.targetChannelId) {
        const body = fillTemplate(rule.text, { author: message.sender.name ?? "Someone", text: text.slice(0, 500) });
        await sendMessage(rule.createdById, rule.targetChannelId, { body, clientId: `workflow-${rule.id}-${message.id}` }, { viaApp: "Workflow" });
      } else if (rule.action === "CREATE_TICKET" && rule.boardId) {
        await createTicket(rule.createdById, { boardId: rule.boardId, title: text.slice(0, 150) || rule.name, description: `From a message by ${message.sender.name ?? "someone"} in chat.` });
      }
      await db.workflowRule.update({ where: { id: rule.id }, data: { lastRunAt: new Date() } });
    } catch {
      console.error(`Workflow "${rule.name}" could not run.`);
    }
  }
}
