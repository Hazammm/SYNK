import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, deleteMessage, forwardMessage, joinChannel, listChannels, listMessages, sendMessage } = await import("../src/features/chat/service");
const { updateChannelSettings } = await import("../src/features/chat/manage");

// admin: workspace admin. asra and bilal: members. outsider: another workspace.
let admin: string, asra: string, bilal: string, outsider: string, workspaceId: string, otherWorkspaceId: string, generalId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
const post = (userId: string, channelId: string, body: string) => sendMessage(userId, channelId, { body, clientMessageId: randomUUID() });
const forward = (userId: string, messageId: string, channelId: string, clientId = randomUUID()) => forwardMessage(userId, messageId, { channelId, clientId });

before(async () => {
  for (const name of ["Admin Person", "Asra Khan", "Bilal Ahmed", "Outsider"]) {
    users.push((await db.user.create({ data: { name, email: `synk-extras-${randomUUID()}@example.test` } })).id);
  }
  [admin, asra, bilal, outsider] = users;
  workspaceId = (await createWorkspace(admin, { name: "Extras workspace" })).id;
  otherWorkspaceId = (await createWorkspace(outsider, { name: "Elsewhere" })).id;
  for (const id of [asra, bilal]) await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id } })).email);
  generalId = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  for (const id of [asra, bilal]) await joinChannel(id, generalId);
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: { in: [workspaceId, otherWorkspaceId] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("forwarding copies a message and says where it came from", async () => {
  const random = await createChannel(asra, workspaceId, { name: `random-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  const original = await post(asra, generalId, "Release notes are ready");
  const copy = await forward(asra, original.id, random.id);
  assert.equal(copy.channelId, random.id);
  assert.equal(copy.body, original.body);
  assert.deepEqual([copy.forwardedFrom?.channelName, copy.forwardedFrom?.authorName], ["general", "Asra Khan"]);
  const listed = (await listMessages(asra, random.id, {})).messages.find(message => message.id === copy.id);
  assert.equal(listed?.forwardedFrom?.channelName, "general");
});

test("a forward from a private conversation does not name it", async () => {
  const secret = await createChannel(asra, workspaceId, { name: `secret-${randomUUID().slice(0, 6)}`, type: "PRIVATE" });
  const original = await post(asra, secret.id, "Private plan");
  const copy = await forward(asra, original.id, generalId);
  assert.equal(copy.forwardedFrom?.channelName, null);
  assert.equal(copy.forwardedFrom?.authorName, "Asra Khan");
});

test("retrying a forward with the same client ID posts it once", async () => {
  const original = await post(asra, generalId, "Only once please");
  const clientId = randomUUID();
  const first = await forward(bilal, original.id, generalId, clientId);
  const second = await forward(bilal, original.id, generalId, clientId);
  assert.equal(first.id, second.id);
});

test("people who cannot read the original, or cannot post in the target, are refused", async () => {
  const secret = await createChannel(asra, workspaceId, { name: `hidden-${randomUUID().slice(0, 6)}`, type: "PRIVATE" });
  const hidden = await post(asra, secret.id, "Not for Bilal");
  await assert.rejects(forward(bilal, hidden.id, generalId), status(404)); // same answer as a missing message
  await assert.rejects(forward(outsider, hidden.id, generalId), status(404));
  await assert.rejects(forward(bilal, "missing-message", generalId), status(404));

  const visible = await post(asra, generalId, "Everyone can read this");
  await assert.rejects(forward(bilal, visible.id, secret.id), status(403)); // not a member of the target

  const news = await createChannel(admin, workspaceId, { name: `news-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await joinChannel(bilal, news.id);
  await updateChannelSettings(admin, news.id, { postingPolicy: "ADMINS" });
  await assert.rejects(forward(bilal, visible.id, news.id), status(403)); // announcement-only
});

test("deleted messages and polls cannot be forwarded", async () => {
  const gone = await post(asra, generalId, "Soon deleted");
  await deleteMessage(asra, gone.id);
  await assert.rejects(forward(asra, gone.id, generalId), status(400));

  const poll = await post(asra, generalId, "Lunch?");
  await db.poll.create({ data: { messageId: poll.id, question: "Lunch?", options: { create: [{ label: "Yes", position: 0 }, { label: "No", position: 1 }] } } });
  await assert.rejects(forward(asra, poll.id, generalId), status(400));
});

test("a forward survives the original being removed", async () => {
  const original = await post(asra, generalId, "Will be hard-deleted");
  const copy = await forward(asra, original.id, generalId);
  await db.message.delete({ where: { id: original.id } });
  const listed = (await listMessages(asra, generalId, {})).messages.find(message => message.id === copy.id);
  assert.equal(listed?.body, original.body);
  assert.equal(listed?.forwardedFrom, null);
});
