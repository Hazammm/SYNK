import { createHash, createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { z } from "zod";
import { db } from "../../lib/db";
import { AppError } from "../../lib/errors";
import { requireChannel, requireWorkspace } from "../../lib/permissions";
import { rateLimit } from "../../lib/rate-limit";
import { isPrivateIp, parsePublicHttpUrl } from "../../lib/unfurl-ssrf";
import { extractPlainText, idSchema } from "../../lib/validation";
import type { ChatMessage } from "../../lib/chat-types";
import { audit } from "../audit/service";
import { listChannels, sendMessage } from "../chat/service";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const nameSchema = z.string().trim().min(1, "Give it a name.").max(60);

// ── API tokens ─────────────────────────────────────────────────────────────────

export async function createApiToken(userId: string, workspaceId: string, input: unknown) {
  const { name } = z.object({ name: nameSchema }).strict().parse(input);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const token = `synk_${randomBytes(24).toString("base64url")}`;
  const row = await db.apiToken.create({ data: { workspaceId, name, tokenHash: hash(token), createdById: userId } });
  await audit({ workspaceId, actorId: userId, action: "app.created", target: `API token "${name}"` });
  return { token: { id: row.id, name: row.name, value: token } }; // the only time the value is shown
}

export async function listApiTokens(userId: string, workspaceId: string) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const rows = await db.apiToken.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, createdAt: true, lastUsedAt: true, createdBy: { select: { name: true } } } });
  return rows.map(row => ({ id: row.id, name: row.name, createdBy: row.createdBy.name, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null }));
}

export async function deleteApiToken(userId: string, workspaceId: string, tokenId: string) {
  idSchema.parse(tokenId);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const row = await db.apiToken.findFirst({ where: { id: tokenId, workspaceId }, select: { name: true } });
  if (!row) throw new AppError(404, "Token not found.");
  await db.apiToken.delete({ where: { id: tokenId } });
  await audit({ workspaceId, actorId: userId, action: "app.deleted", target: `API token "${row.name}"` });
  return { removed: true };
}

// The token from an "Authorization: Bearer synk_..." header. Unknown and malformed tokens get the same answer.
export async function authenticateApiToken(header: string | null) {
  const token = header?.match(/^Bearer (synk_[A-Za-z0-9_-]{20,64})$/)?.[1];
  const row = token ? await db.apiToken.findUnique({ where: { tokenHash: hash(token) } }) : null;
  if (!row) throw new AppError(401, "Missing or invalid API token.");
  rateLimit(`api-token:${row.id}`, 60);
  // The creator must still be a workspace admin; otherwise the token stops working.
  await requireWorkspace(row.createdById, row.workspaceId, "workspace:manage").catch(() => { throw new AppError(401, "Missing or invalid API token."); });
  await db.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
  return row;
}

type Token = Awaited<ReturnType<typeof authenticateApiToken>>;

// GET /api/v1/channels: the channels the token's creator is in, so a tool can find where to post.
export async function apiListChannels(token: Token) {
  const channels = await listChannels(token.createdById, token.workspaceId);
  return channels.filter(channel => channel.joined && (channel.type === "PUBLIC" || channel.type === "PRIVATE")).map(channel => ({ id: channel.id, name: channel.name, private: channel.type === "PRIVATE" }));
}

// POST /api/v1/messages: posts as the token, through the normal send path and its checks.
export async function apiPostMessage(token: Token, input: unknown) {
  const { channelId, text } = z.object({ channelId: idSchema, text: z.string().trim().min(1, "Write a message first.").max(4000) }).strict().parse(input);
  const channel = await requireChannel(token.createdById, channelId).catch(() => null);
  if (!channel || channel.workspaceId !== token.workspaceId) throw new AppError(404, "Channel not found.");
  const message = await sendMessage(token.createdById, channelId, { body: text, clientId: `api-${randomBytes(12).toString("hex")}` }, { viaApp: token.name });
  return { messageId: message.id };
}

// ── Outgoing webhooks ──────────────────────────────────────────────────────────

export async function createOutgoingWebhook(userId: string, workspaceId: string, input: unknown) {
  const { name, channelId, url } = z.object({ name: nameSchema, channelId: idSchema, url: z.string().trim().max(500) }).strict().parse(input);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const channel = await requireChannel(userId, channelId);
  if (channel.workspaceId !== workspaceId) throw new AppError(404, "Channel not found.");
  // Only public channels: everyone in the workspace can already read what is sent out.
  if (channel.type !== "PUBLIC") throw new AppError(400, "Outgoing webhooks work for public channels only.");
  const target = parsePublicHttpUrl(url);
  if (!target || target.protocol !== "https:") throw new AppError(400, "Use a public https:// address.");
  const secret = randomBytes(32).toString("hex");
  const row = await db.outgoingWebhook.create({ data: { workspaceId, channelId, name, url: target.href, secret, createdById: userId } });
  await audit({ workspaceId, actorId: userId, action: "app.created", target: `Outgoing webhook "${name}" from #${channel.name} to ${target.host}` });
  return { webhook: { id: row.id, name: row.name, url: row.url, secret } }; // the secret is shown once
}

export async function listOutgoingWebhooks(userId: string, workspaceId: string) {
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const rows = await db.outgoingWebhook.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, url: true, lastSentAt: true, lastStatus: true, channel: { select: { name: true } } } });
  return rows.map(row => ({ id: row.id, name: row.name, url: row.url, channel: row.channel.name, lastSentAt: row.lastSentAt?.toISOString() ?? null, lastStatus: row.lastStatus }));
}

export async function deleteOutgoingWebhook(userId: string, workspaceId: string, hookId: string) {
  idSchema.parse(hookId);
  await requireWorkspace(userId, workspaceId, "workspace:manage");
  const row = await db.outgoingWebhook.findFirst({ where: { id: hookId, workspaceId }, select: { name: true } });
  if (!row) throw new AppError(404, "Webhook not found.");
  await db.outgoingWebhook.delete({ where: { id: hookId } });
  await audit({ workspaceId, actorId: userId, action: "app.deleted", target: `Outgoing webhook "${row.name}"` });
  return { removed: true };
}

// The signature a receiver checks: HMAC-SHA256 of the exact body with the webhook's secret.
export const signBody = (secret: string, body: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

// Sends a new public-channel message to the channel's outgoing webhooks. Messages posted by apps are not sent,
// so two apps cannot loop. A host that resolves to a private address is skipped. Never throws.
const resolveHost = async (host: string) => (await lookup(host, { all: true })).map(item => item.address);

export async function deliverOutgoing(message: ChatMessage, send: typeof fetch = fetch, resolve = resolveHost) {
  if (message.viaApp || message.threadRootId) return;
  const hooks = await db.outgoingWebhook.findMany({ where: { channelId: message.channelId, channel: { type: "PUBLIC" } }, include: { channel: { select: { name: true } } } });
  await Promise.allSettled(hooks.map(async hook => {
    let status = 0;
    try {
      const url = new URL(hook.url);
      const addresses = await resolve(url.hostname);
      if (!addresses.length || addresses.some(address => isPrivateIp(address))) throw new Error("private address");
      const body = JSON.stringify({
        event: "message", workspaceId: hook.workspaceId, channel: { id: hook.channelId, name: hook.channel.name },
        message: { id: message.id, text: extractPlainText(message.body), author: message.sender.name, createdAt: message.createdAt },
      });
      const response = await send(hook.url, {
        method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(5_000),
        headers: { "Content-Type": "application/json", "User-Agent": "Synk-Webhook", "X-Synk-Signature": signBody(hook.secret, body) },
      });
      status = response.status;
    } catch {
      status = 0;
    }
    await db.outgoingWebhook.update({ where: { id: hook.id }, data: { lastSentAt: new Date(), lastStatus: status } });
  }));
}
