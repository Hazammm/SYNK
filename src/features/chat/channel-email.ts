import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requireChannel, requireWorkspace } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";
import { sendMessage } from "./service";

// Email into a channel. Mail sent to <key>@INBOUND_EMAIL_DOMAIN reaches Synk through Mailgun or Postmark inbound
// routing and is posted in the channel, labelled "via Email". Off until the domain and a provider secret are set.
export function inboundEmailDomain() {
  const domain = process.env.INBOUND_EMAIL_DOMAIN?.trim();
  return domain && (process.env.MAILGUN_WEBHOOK_SIGNING_KEY || process.env.POSTMARK_INBOUND_SECRET) ? domain : null;
}

const address = (key: string | null) => (key && inboundEmailDomain() ? `${key}@${inboundEmailDomain()}` : null);

export async function getChannelEmail(userId: string, channelId: string) {
  const channel = await requireChannel(userId, channelId);
  const member = await requireWorkspace(userId, channel.workspaceId);
  return { available: Boolean(inboundEmailDomain()), address: address(channel.emailKey), canManage: channel.createdById === userId || member.role === "ADMIN" };
}

export async function setChannelEmail(userId: string, channelId: string, input: unknown) {
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(input);
  if (!inboundEmailDomain()) throw new AppError(503, "Email into channels is not set up on this server.");
  const channel = await requireChannel(userId, channelId);
  const member = await requireWorkspace(userId, channel.workspaceId, "workspace:member");
  if (channel.type === "DM" || channel.type === "GROUP_DM") throw new AppError(400, "Direct messages can't have an email address.");
  if (channel.createdById !== userId && member.role !== "ADMIN") throw new AppError(403, "Only the channel's creator or a workspace admin can change this.");
  if (channel.archivedAt && enabled) throw new AppError(400, "This channel is archived.");
  const updated = await db.channel.update({
    where: { id: channelId },
    data: enabled ? { emailKey: randomBytes(9).toString("hex"), emailById: userId } : { emailKey: null, emailById: null },
  });
  return { address: address(updated.emailKey) };
}

const same = (a: string, b: string) => {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

// Mailgun signs timestamp + token with the webhook signing key; timestamps older than 15 minutes are refused.
export function validMailgunSignature(fields: { timestamp?: string; token?: string; signature?: string }, now = Date.now()) {
  const key = process.env.MAILGUN_WEBHOOK_SIGNING_KEY;
  const { timestamp = "", token = "", signature = "" } = fields;
  if (!key || !timestamp || !token || !(Math.abs(now / 1000 - Number(timestamp)) <= 15 * 60)) return false;
  return same(createHmac("sha256", key).update(timestamp + token).digest("hex"), signature);
}

// Postmark calls the inbound URL with basic auth; the password must be POSTMARK_INBOUND_SECRET.
export function validPostmarkAuth(header: string | null) {
  const secret = process.env.POSTMARK_INBOUND_SECRET;
  if (!secret || !header?.startsWith("Basic ")) return false;
  const password = Buffer.from(header.slice(6), "base64").toString("utf8").split(":").slice(1).join(":");
  return same(secret, password);
}

const MAX_TEXT = 3500;

// Posts one received email. Unknown addresses, and channels whose email owner has left, are refused (404).
// A provider retrying the same email (same Message-Id) posts it once.
export async function receiveEmail(email: { recipient: string; from: string; subject: string; text: string; messageId?: string }) {
  const key = email.recipient.trim().toLowerCase().match(/^([a-f0-9]{18})@/)?.[1];
  const channel = key ? await db.channel.findUnique({ where: { emailKey: key } }) : null;
  if (!channel?.emailById || channel.archivedAt) throw new AppError(404, "No channel has this address.");
  rateLimit(`channel-email:${channel.id}`, 30);
  const owner = await db.channelMember.findUnique({ where: { channelId_userId: { channelId: channel.id, userId: channel.emailById } } });
  if (!owner) throw new AppError(404, "No channel has this address.");
  const full = email.text.trim();
  const text = full.slice(0, MAX_TEXT) + (full.length > MAX_TEXT ? "…" : "");
  const body = [`**${email.subject.trim().slice(0, 200) || "(no subject)"}**`, `From ${email.from.trim().slice(0, 200)}`, "", text || "(empty email)"].join("\n");
  const clientId = `email-${createHash("sha256").update(email.messageId || randomBytes(16).toString("hex")).digest("hex").slice(0, 32)}`;
  const message = await sendMessage(channel.emailById, channel.id, { body, clientId }, { viaApp: "Email" });
  return { ok: true, messageId: message.id };
}
