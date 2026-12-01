import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
for (const name of ["MAILTRAP_HOST", "MAILTRAP_PORT", "MAILTRAP_USER", "MAILTRAP_PASS", "MAILTRAP_API_TOKEN", "MAIL_FROM"]) process.env[name] = "";
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember, removeMember } = await import("../src/features/workspaces/service");
const { exportWorkspace, updateWorkspaceSettings } = await import("../src/features/workspaces/admin");
const { createChannel, joinChannel } = await import("../src/features/chat/service");
const { removeChannelMember, updateChannelSettings } = await import("../src/features/chat/manage");
const { createProject, setProjectAccess } = await import("../src/features/projects/service");
const { createWebhook, deleteWebhook } = await import("../src/features/apps/service");
const { listAudit } = await import("../src/features/audit/service");

// admin: workspace admin. asra and bilal: members.
let admin: string, asra: string, bilal: string, workspaceId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
const latest = async () => (await listAudit(admin, workspaceId))[0];

before(async () => {
  for (const name of ["Admin Person", "Asra Khan", "Bilal Ahmed"]) {
    users.push((await db.user.create({ data: { name, email: `synk-audit-${randomUUID()}@example.test` } })).id);
  }
  [admin, asra, bilal] = users;
  workspaceId = (await createWorkspace(admin, { name: "Audit workspace" })).id;
  for (const id of [asra, bilal]) await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id } })).email);
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("workspace, channel, project and app changes are recorded, newest first", async () => {
  await updateWorkspaceSettings(admin, workspaceId, { name: "Audit HQ", invitePolicy: "EVERYONE" });
  assert.deepEqual([(await latest()).action, (await latest()).target, (await latest()).actor], ["workspace.settings", "Changed name, who can invite", "Admin Person"]);

  const room = await createChannel(admin, workspaceId, { name: `room-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await updateChannelSettings(admin, room.id, { archived: true });
  assert.equal((await latest()).target, `#${room.name}: archived`);
  await updateChannelSettings(admin, room.id, { archived: false, postingPolicy: "ADMINS" });
  assert.equal((await latest()).target, `#${room.name}: unarchived, made announcement-only`);
  await joinChannel(asra, room.id);
  await removeChannelMember(admin, room.id, asra);
  assert.deepEqual([(await latest()).action, (await latest()).target], ["channel.member_removed", `#${room.name}: Asra Khan`]);

  const project = await createProject(admin, workspaceId, { name: "Audit project", key: "AUD" });
  assert.equal((await latest()).target, "Audit project (AUD)");
  await setProjectAccess(admin, project.id, { userId: asra, level: "READ" });
  assert.equal((await latest()).target, "Audit project: Asra Khan can view");
  await setProjectAccess(admin, project.id, { userId: asra, level: null });
  assert.equal((await latest()).target, "Audit project: Asra Khan no access");

  const { webhook } = await createWebhook(admin, workspaceId, { name: "CI bot", channelId: room.id });
  assert.equal((await latest()).target, `Incoming webhook "CI bot" for #${room.name}`);
  await deleteWebhook(admin, workspaceId, webhook.id);
  assert.equal((await latest()).action, "app.deleted");

  await exportWorkspace(admin, workspaceId);
  assert.equal((await latest()).action, "workspace.exported");
  await removeMember(admin, workspaceId, bilal);
  assert.deepEqual([(await latest()).action, (await latest()).target], ["member.removed", "Bilal Ahmed"]);
});

test("refused changes are not recorded, and only admins can read the log", async () => {
  const before = (await listAudit(admin, workspaceId)).length;
  await assert.rejects(updateWorkspaceSettings(asra, workspaceId, { name: "Sneaky" }), status(403));
  await assert.rejects(createProject(asra, workspaceId, { name: "Nope", key: "NOP" }), status(403));
  assert.equal((await listAudit(admin, workspaceId)).length, before);
  await assert.rejects(listAudit(asra, workspaceId), status(403));
});
