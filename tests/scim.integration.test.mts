import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { listChannels } = await import("../src/features/chat/service");
const scim = await import("../src/features/workspaces/scim");

let admin: string, member: string, workspaceId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;

before(async () => {
  for (const name of ["Admin Person", "Member Person"]) users.push((await db.user.create({ data: { name, email: `synk-scim-${randomUUID()}@example.test` } })).id);
  [admin, member] = users;
  workspaceId = (await createWorkspace(admin, { name: "SCIM workspace" })).id;
  await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id: member } })).email);
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { OR: [{ id: { in: users } }, { email: { startsWith: "synk-scim-new-" } }] } });
  await db.$disconnect();
});

test("only admins make SCIM tokens, and a token only works until it is replaced", async () => {
  await assert.rejects(scim.createScimToken(member, workspaceId), status(403));
  await assert.rejects(scim.authenticateScim(null), status(401));
  const first = (await scim.createScimToken(admin, workspaceId)).token;
  assert.deepEqual(await scim.authenticateScim(`Bearer ${first}`), { workspaceId, actorId: admin });
  const second = (await scim.createScimToken(admin, workspaceId)).token;
  await assert.rejects(scim.authenticateScim(`Bearer ${first}`), status(401));
  assert.equal((await scim.authenticateScim(`Bearer ${second}`)).workspaceId, workspaceId);
});

test("the identity provider creates, finds, deactivates, reactivates and removes a member", async () => {
  const { token } = await scim.createScimToken(admin, workspaceId);
  const auth = await scim.authenticateScim(`Bearer ${token}`);
  const email = `synk-scim-new-${randomUUID()}@example.test`;

  const created = await scim.createScimUser(auth, { userName: email, name: { givenName: "Noor", familyName: "Ali" }, emails: [{ value: email, primary: true }], active: true });
  assert.equal(created.active, true);
  assert.equal(created.displayName, "Noor Ali");
  await assert.rejects(scim.createScimUser(auth, { userName: email }), status(409));
  assert.ok((await listChannels(created.id, workspaceId)).some(channel => channel.isDefault), "joins #general");

  const found = await scim.listScimUsers(auth, new URLSearchParams({ filter: `userName eq "${email.toUpperCase()}"` }));
  assert.equal(found.totalResults, 1);
  assert.equal(found.Resources[0].id, created.id);

  const off = await scim.patchScimUser(auth, created.id, { Operations: [{ op: "replace", value: { active: false } }] });
  assert.equal(off.active, false);
  assert.equal(await db.membership.count({ where: { workspaceId, userId: created.id } }), 0);
  const on = await scim.patchScimUser(auth, created.id, { Operations: [{ op: "Replace", path: "active", value: true }, { op: "replace", path: "displayName", value: "Noor A." }] });
  assert.deepEqual([on.active, on.displayName], [true, "Noor A."]);

  await scim.deleteScimUser(auth, created.id);
  assert.equal((await scim.getScimUser(auth, created.id)).active, false);
  await assert.rejects(scim.getScimUser(auth, randomUUID()), status(404));
});

test("a token stops working when its admin is no longer an admin, and when turned off", async () => {
  const { token } = await scim.createScimToken(admin, workspaceId);
  await db.membership.update({ where: { workspaceId_userId: { workspaceId, userId: admin } }, data: { role: "MEMBER" } });
  await assert.rejects(scim.authenticateScim(`Bearer ${token}`), status(401));
  await db.membership.update({ where: { workspaceId_userId: { workspaceId, userId: admin } }, data: { role: "ADMIN" } });
  await scim.revokeScimToken(admin, workspaceId);
  await assert.rejects(scim.authenticateScim(`Bearer ${token}`), status(401));
});
