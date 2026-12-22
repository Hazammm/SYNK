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
const { applyRetention, exportWorkspace, getWorkspaceSettings, searchAllMessages, updateWorkspaceSettings } = await import("../src/features/workspaces/admin");
const { createChannel, createDirectMessage, joinChannel, listChannels, sendMessage } = await import("../src/features/chat/service");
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

test("retention deletes old messages, unless the workspace is on legal hold", async () => {
  const general = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  const post = (body: string) => sendMessage(admin, general, { body, clientMessageId: randomUUID() });
  const old = await post("From last year");
  const recent = await post("From today");
  await db.message.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 40 * 24 * 3_600_000) } });
  const exists = async (id: string) => Boolean(await db.message.findUnique({ where: { id }, select: { id: true } }));

  await applyRetention();
  assert.equal(await exists(old.id), true); // no retention set: kept forever

  await updateWorkspaceSettings(admin, workspaceId, { messageRetentionDays: 30, legalHold: true });
  const settings = await getWorkspaceSettings(admin, workspaceId) as { messageRetentionDays: number | null; legalHold: boolean }; // admins see both
  assert.deepEqual([settings.messageRetentionDays, settings.legalHold], [30, true]);
  assert.equal((await latest()).target, "Changed message retention to 30 days, legal hold on");
  await applyRetention();
  assert.equal(await exists(old.id), true); // legal hold keeps everything

  await updateWorkspaceSettings(admin, workspaceId, { legalHold: false });
  await applyRetention();
  assert.deepEqual([await exists(old.id), await exists(recent.id)], [false, true]);

  await assert.rejects(updateWorkspaceSettings(admin, workspaceId, { messageRetentionDays: 0 }), (error: unknown) => (error as Error).name === "ZodError");
  await assert.rejects(updateWorkspaceSettings(asra, workspaceId, { legalHold: true }), status(403));
  await updateWorkspaceSettings(admin, workspaceId, { messageRetentionDays: null });
});

test("timers left running: alert by default, admins change it, members can read it, and it is audited", async () => {
  const rule = async (user: string) => (await getWorkspaceSettings(user, workspaceId) as { timerAway: string }).timerAway;
  assert.equal(await rule(asra), "ALERT");
  await updateWorkspaceSettings(admin, workspaceId, { timerAway: "PAUSE" });
  assert.deepEqual([await rule(admin), await rule(asra)], ["PAUSE", "PAUSE"]);
  assert.equal((await latest()).target, "Changed timers left running to alert admins and pause");
  await updateWorkspaceSettings(admin, workspaceId, { timerAway: "OFF" });
  assert.equal(await rule(asra), "OFF");
  assert.equal((await latest()).target, "Changed timers left running to do nothing");
  await assert.rejects(updateWorkspaceSettings(asra, workspaceId, { timerAway: "ALERT" }), status(403));
  await assert.rejects(updateWorkspaceSettings(admin, workspaceId, { timerAway: "SLEEP" }), (error: unknown) => (error as Error).name === "ZodError");
  assert.equal(await rule(admin), "OFF");
  await updateWorkspaceSettings(admin, workspaceId, { timerAway: "ALERT" });
});

test("admins can search every message, and each search is audited", async () => {
  const dm = await createDirectMessage(admin, workspaceId, { userIds: [asra] });
  await sendMessage(asra, dm.id, { body: "the vendor contract is attached", clientMessageId: randomUUID() });
  const secret = await createChannel(asra, workspaceId, { name: `legal-${randomUUID().slice(0, 6)}`, type: "PRIVATE" });
  await sendMessage(asra, secret.id, { body: "vendor contract signed", clientMessageId: randomUUID() });

  const found = await searchAllMessages(admin, workspaceId, { query: "vendor contract" });
  assert.deepEqual(found.map(item => item.place).sort(), [`#${secret.name}`, "Direct message"]); // includes places the admin is not in
  assert.equal(found[0].author, "Asra Khan");
  assert.deepEqual([(await latest()).action, (await latest()).target], ["messages.searched", '"vendor contract"']);
  await assert.rejects(searchAllMessages(asra, workspaceId, { query: "vendor" }), status(403));
  await assert.rejects(searchAllMessages(admin, workspaceId, { query: "v" }), (error: unknown) => (error as Error).name === "ZodError");
});
