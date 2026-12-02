import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requireWorkspace } from "@/lib/permissions";
import { emailSchema } from "@/lib/validation";
import { audit } from "../audit/service";
import { joinFromInvite } from "./invites";
import { removeMember } from "./service";

// SCIM 2.0 user provisioning (RFC 7643/7644), so an identity provider such as Okta or Microsoft Entra ID can add,
// update, deactivate and remove workspace members. Off until a workspace admin creates a SCIM token.
const USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
const LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function scimStatus(adminId: string, workspaceId: string) {
  await requireWorkspace(adminId, workspaceId, "workspace:manage");
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { scimTokenHash: true } });
  return { enabled: Boolean(workspace.scimTokenHash) };
}

// A new token replaces the old one, which stops working at once. It is shown once.
export async function createScimToken(adminId: string, workspaceId: string) {
  await requireWorkspace(adminId, workspaceId, "workspace:manage");
  const token = `scim_${randomBytes(24).toString("base64url")}`;
  await db.workspace.update({ where: { id: workspaceId }, data: { scimTokenHash: hash(token), scimTokenById: adminId } });
  await audit({ workspaceId, actorId: adminId, action: "app.created", target: "SCIM provisioning" });
  return { token };
}

export async function revokeScimToken(adminId: string, workspaceId: string) {
  await requireWorkspace(adminId, workspaceId, "workspace:manage");
  await db.workspace.update({ where: { id: workspaceId }, data: { scimTokenHash: null, scimTokenById: null } });
  await audit({ workspaceId, actorId: adminId, action: "app.deleted", target: "SCIM provisioning" });
  return { enabled: false };
}

export type ScimAuth = { workspaceId: string; actorId: string };

// Bearer token to workspace. Changes are made, and audited, as the admin who created the token, while still an admin.
export async function authenticateScim(header: string | null): Promise<ScimAuth> {
  const token = header?.match(/^Bearer\s+(scim_[A-Za-z0-9_-]{20,})$/)?.[1];
  const workspace = token ? await db.workspace.findUnique({ where: { scimTokenHash: hash(token) }, select: { id: true, scimTokenById: true } }) : null;
  if (!workspace?.scimTokenById) throw new AppError(401, "Invalid SCIM token.");
  const admin = await db.membership.findUnique({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: workspace.scimTokenById } } });
  if (admin?.role !== "ADMIN") throw new AppError(401, "The admin who created this SCIM token is no longer an admin. Create a new token.");
  return { workspaceId: workspace.id, actorId: workspace.scimTokenById };
}

type Row = { id: string; name: string | null; email: string | null; createdAt: Date };
const resource = (user: Row, active: boolean) => {
  const [givenName = "", ...rest] = (user.name ?? "").split(" ");
  return {
    schemas: [USER_SCHEMA], id: user.id, userName: user.email, displayName: user.name, active,
    name: { formatted: user.name, givenName, familyName: rest.join(" ") },
    emails: user.email ? [{ value: user.email, primary: true }] : [],
    meta: { resourceType: "User", created: user.createdAt.toISOString(), location: `/api/scim/v2/Users/${user.id}` },
  };
};
const userSelect = { id: true, name: true, email: true, createdAt: true } as const;

export async function listScimUsers(auth: ScimAuth, params: URLSearchParams) {
  const email = params.get("filter")?.match(/^userName eq "([^"]+)"$/i)?.[1]?.toLowerCase();
  const startIndex = Math.max(1, Number(params.get("startIndex")) || 1);
  const count = Math.min(200, Math.max(0, Number(params.get("count") ?? 100) || 0));
  const where = { workspaceId: auth.workspaceId, ...(email && { user: { email: { equals: email, mode: "insensitive" as const } } }) };
  const [total, rows] = await Promise.all([
    db.membership.count({ where }),
    db.membership.findMany({ where, orderBy: { createdAt: "asc" }, skip: startIndex - 1, take: count, select: { user: { select: userSelect } } }),
  ]);
  return { schemas: [LIST_SCHEMA], totalResults: total, startIndex, itemsPerPage: rows.length, Resources: rows.map(row => resource(row.user, true)) };
}

// A user the identity provider knows is shown even after being deactivated here, as inactive.
export async function getScimUser(auth: ScimAuth, userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { ...userSelect, memberships: { where: { workspaceId: auth.workspaceId }, select: { role: true } } } });
  const known = user && (user.memberships.length || await db.auditLog.count({ where: { workspaceId: auth.workspaceId, action: "member.provisioned", target: user.id } }));
  if (!user || !known) throw new AppError(404, "User not found.");
  return resource(user, user.memberships.length > 0);
}

const scimUserSchema = z.object({
  userName: z.string(),
  displayName: z.string().max(80).optional(),
  name: z.object({ formatted: z.string().optional(), givenName: z.string().optional(), familyName: z.string().optional() }).partial().optional(),
  emails: z.array(z.object({ value: z.string(), primary: z.boolean().optional() })).optional(),
  active: z.boolean().optional(),
}).passthrough();

const nameOf = (input: z.infer<typeof scimUserSchema>) =>
  (input.displayName || input.name?.formatted || [input.name?.givenName, input.name?.familyName].filter(Boolean).join(" ")).trim().slice(0, 80) || undefined;

async function activate(auth: ScimAuth, userId: string) {
  await db.$transaction(async tx => {
    await joinFromInvite(tx, { workspaceId: auth.workspaceId, role: "MEMBER", channelIds: [] }, userId);
    const general = await tx.channel.findMany({ where: { workspaceId: auth.workspaceId, isDefault: true }, select: { id: true } });
    await tx.channelMember.createMany({ data: general.map(channel => ({ channelId: channel.id, workspaceId: auth.workspaceId, userId })), skipDuplicates: true });
  });
}

// Creates the person (they sign in with single sign-on, Google, or a password reset) and adds them as a member.
export async function createScimUser(auth: ScimAuth, input: unknown) {
  const data = scimUserSchema.parse(input);
  const email = emailSchema.parse((data.emails?.find(item => item.primary) ?? data.emails?.[0])?.value ?? data.userName);
  const existing = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (existing && await db.membership.findUnique({ where: { workspaceId_userId: { workspaceId: auth.workspaceId, userId: existing.id } } })) {
    throw new AppError(409, "This user is already a member.");
  }
  const user = existing ?? await db.user.create({ data: { email, name: nameOf(data) ?? email.split("@")[0] }, select: { id: true } });
  if (data.active !== false) await activate(auth, user.id);
  await audit({ workspaceId: auth.workspaceId, actorId: auth.actorId, action: "member.provisioned", target: user.id });
  return getScimUser(auth, user.id);
}

async function setActive(auth: ScimAuth, userId: string, active: boolean) {
  const member = await db.membership.findUnique({ where: { workspaceId_userId: { workspaceId: auth.workspaceId, userId } } });
  if (active && !member) await activate(auth, userId);
  if (!active && member) await removeMember(auth.actorId, auth.workspaceId, userId);
}

// PATCH with Operations, as Okta and Entra send: { op: "replace", path: "active", value: false } or { op: "replace", value: { active: false } }.
export async function patchScimUser(auth: ScimAuth, userId: string, input: unknown) {
  await getScimUser(auth, userId);
  const { Operations } = z.object({ Operations: z.array(z.object({ op: z.string(), path: z.string().optional(), value: z.unknown() })).max(20) }).passthrough().parse(input);
  for (const operation of Operations) {
    if (!/^(replace|add)$/i.test(operation.op)) continue;
    const value = (operation.path ? { [operation.path]: operation.value } : operation.value) as Record<string, unknown>;
    if (typeof value?.active === "boolean" || value?.active === "False" || value?.active === "True") await setActive(auth, userId, value.active === true || value.active === "True");
    const name = typeof value?.displayName === "string" ? value.displayName : typeof value?.["name.formatted"] === "string" ? value["name.formatted"] as string : null;
    if (name?.trim()) await db.user.update({ where: { id: userId }, data: { name: name.trim().slice(0, 80) } });
  }
  return getScimUser(auth, userId);
}

export async function replaceScimUser(auth: ScimAuth, userId: string, input: unknown) {
  await getScimUser(auth, userId);
  const data = scimUserSchema.parse(input);
  const name = nameOf(data);
  if (name) await db.user.update({ where: { id: userId }, data: { name } });
  if (data.active !== undefined) await setActive(auth, userId, data.active);
  return getScimUser(auth, userId);
}

export async function deleteScimUser(auth: ScimAuth, userId: string) {
  await getScimUser(auth, userId);
  await setActive(auth, userId, false);
}
