import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
for (const name of ["MAILTRAP_HOST", "MAILTRAP_PORT", "MAILTRAP_USER", "MAILTRAP_PASS", "MAILTRAP_API_TOKEN", "MAIL_FROM"]) process.env[name] = "";
const { db } = await import("../src/lib/db");
const { createInviteToken, hashInviteToken } = await import("../src/lib/invite-token");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { acceptInvite, createInvites } = await import("../src/features/workspaces/invites");
const { createChannel, joinChannel, listChannels, sendMessage } = await import("../src/features/chat/service");
const { createProject, listProjects } = await import("../src/features/projects/service");

let admin: string, member: string, workspaceId: string, generalId: string, clientsId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;

before(async () => {
  for (const name of ["Admin Person", "Member Person"]) users.push((await db.user.create({ data: { name, email: `synk-guests-${randomUUID()}@example.test` } })).id);
  [admin, member] = users;
  workspaceId = (await createWorkspace(admin, { name: "Guest workspace" })).id;
  await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id: member } })).email);
  generalId = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  clientsId = (await createChannel(admin, workspaceId, { name: `clients-${randomUUID().slice(0, 6)}`, type: "PUBLIC" })).id;
  await createProject(admin, workspaceId, { name: "Internal", key: "INT" });
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("only admins invite guests, and only into this workspace's channels", async () => {
  await assert.rejects(createInvites(member, workspaceId, { emails: ["guest@example.test"], guestChannelIds: [clientsId] }), status(403));
  await assert.rejects(createInvites(admin, workspaceId, { emails: ["guest@example.test"], guestChannelIds: ["not-a-channel"] }), status(400));
});

test("a guest joins only their channel and cannot browse, join, create or invite", async () => {
  const token = createInviteToken();
  const email = `synk-guest-${randomUUID()}@example.test`;
  await db.invite.create({ data: { workspaceId, email, role: "GUEST", channelIds: [clientsId], tokenHash: hashInviteToken(token), expiresAt: new Date(Date.now() + 60_000), invitedById: admin } });
  const { user } = await acceptInvite(token, { name: "Client Guest", password: "a-long-guest-password-1" });
  users.push(user.id);

  assert.equal((await db.membership.findUniqueOrThrow({ where: { workspaceId_userId: { workspaceId, userId: user.id } } })).role, "GUEST");
  assert.deepEqual((await listChannels(user.id, workspaceId)).map(channel => channel.id), [clientsId]);
  assert.equal((await listProjects(user.id, workspaceId)).length, 0);
  await sendMessage(user.id, clientsId, { body: "Hello from the client", clientMessageId: randomUUID() });

  await assert.rejects(joinChannel(user.id, generalId), status(403));
  await assert.rejects(createChannel(user.id, workspaceId, { name: "side-chat", type: "PUBLIC" }), status(403));
  await assert.rejects(createInvites(user.id, workspaceId, { emails: ["friend@example.test"] }), status(403));
});
