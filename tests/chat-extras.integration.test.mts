import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, deleteMessage, forwardMessage, joinChannel, leaveChannel, listChannels, listMessages, sendMessage } = await import("../src/features/chat/service");
const { getDraft, listDrafts, saveDraft, setChannelStarred, updateChannelSettings } = await import("../src/features/chat/manage");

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

const doc = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

test("drafts are kept per person and conversation, newest first", async () => {
  const design = await createChannel(asra, workspaceId, { name: `design-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  assert.deepEqual(await saveDraft(asra, generalId, { body: doc("Half a thought") }), { saved: true });
  await saveDraft(asra, design.id, { body: doc("Mockups by Friday") });
  await saveDraft(asra, design.id, { body: doc("Mockups by Thursday") }); // updating keeps one draft
  assert.equal((await getDraft(asra, design.id)).body, doc("Mockups by Thursday"));
  assert.deepEqual((await listDrafts(asra, workspaceId)).map(item => [item.place, item.snippet]), [[`#${design.name}`, "Mockups by Thursday"], ["#general", "Half a thought"]]);
  assert.deepEqual(await listDrafts(bilal, workspaceId), []); // drafts are private
  assert.equal((await getDraft(bilal, generalId)).body, "");
});

test("an empty draft is removed, and sending a message clears the draft", async () => {
  const room = await createChannel(asra, workspaceId, { name: `room-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await saveDraft(asra, room.id, { body: doc("Typing...") });
  assert.deepEqual(await saveDraft(asra, room.id, { body: doc("   ") }), { saved: false });
  assert.equal((await getDraft(asra, room.id)).body, "");

  await saveDraft(asra, room.id, { body: doc("Will send this") });
  const root = await post(asra, room.id, doc("Will send this"));
  assert.equal((await getDraft(asra, room.id)).body, "");

  await saveDraft(asra, room.id, { body: doc("Still drafting") });
  await sendMessage(asra, room.id, { body: "A thread reply", clientMessageId: randomUUID(), parentId: root.id });
  assert.equal((await getDraft(asra, room.id)).body, doc("Still drafting")); // thread replies leave it alone
});

test("drafts need access to the conversation, and leaving hides them", async () => {
  const secret = await createChannel(asra, workspaceId, { name: `quiet-${randomUUID().slice(0, 6)}`, type: "PRIVATE" });
  await assert.rejects(saveDraft(bilal, secret.id, { body: doc("Sneaky") }), status(403));
  await assert.rejects(getDraft(outsider, generalId), status(403));
  await assert.rejects(listDrafts(outsider, workspaceId), status(403));
  await assert.rejects(saveDraft(asra, generalId, { body: "x".repeat(20_001) }), (error: unknown) => (error as Error).name === "ZodError");

  const temp = await createChannel(bilal, workspaceId, { name: `temp-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await saveDraft(bilal, temp.id, { body: doc("Before leaving") });
  await leaveChannel(bilal, temp.id);
  assert.deepEqual((await listDrafts(bilal, workspaceId)).map(item => item.channelId), []);
});

test("stars are personal and need membership", async () => {
  const lounge = await createChannel(asra, workspaceId, { name: `lounge-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  assert.deepEqual(await setChannelStarred(asra, lounge.id, true), { starred: true });
  const starredFor = async (userId: string) => (await listChannels(userId, workspaceId)).find(channel => channel.id === lounge.id)?.starred;
  assert.equal(await starredFor(asra), true);
  await joinChannel(bilal, lounge.id);
  assert.equal(await starredFor(bilal), false); // another person's star does not show for you
  await setChannelStarred(asra, lounge.id, false);
  assert.equal(await starredFor(asra), false);

  const secret = await createChannel(asra, workspaceId, { name: `vault-${randomUUID().slice(0, 6)}`, type: "PRIVATE" });
  await assert.rejects(setChannelStarred(bilal, secret.id, true), status(403));
  await assert.rejects(setChannelStarred(outsider, generalId, true), status(403));
  await assert.rejects(setChannelStarred(asra, lounge.id, "yes"), (error: unknown) => (error as Error).name === "ZodError");
});

test("pages pinned to a channel show only to people who can open their project", async () => {
  const { createProject, setProjectAccess } = await import("../src/features/projects/service");
  const { createDoc } = await import("../src/features/docs/service");
  const { listChannelDocs, pinChannelDoc, unpinChannelDoc } = await import("../src/features/chat/channel-docs");
  const project = await createProject(admin, workspaceId, { name: "Docs project", key: `D${randomUUID().slice(0, 4).toUpperCase().replace(/[^A-Z]/g, "Q")}` });
  await setProjectAccess(admin, project.id, { userId: asra, level: "READ" });
  const doc = await createDoc(admin, project.id, { title: "Launch plan" });
  const room = await createChannel(asra, workspaceId, { name: `launch-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await joinChannel(bilal, room.id);

  await assert.rejects(pinChannelDoc(bilal, room.id, { docId: doc.id }), status(404)); // Bilal cannot open the project
  assert.deepEqual(await pinChannelDoc(asra, room.id, { docId: doc.id }), { pinned: true });
  await pinChannelDoc(asra, room.id, { docId: doc.id }); // pinning twice keeps one pin
  assert.deepEqual((await listChannelDocs(asra, room.id)).map(item => [item.title, item.project]), [["Launch plan", "Docs project"]]);
  assert.match((await listChannelDocs(asra, room.id))[0].url, new RegExp(`^/w/${workspaceId}/docs\\?projectId=`));
  assert.deepEqual(await listChannelDocs(bilal, room.id), []); // in the channel, but no project access
  await assert.rejects(listChannelDocs(outsider, room.id), status(403));

  const elsewhere = await createWorkspace(outsider, { name: "Other docs" });
  try {
    const otherProject = await createProject(outsider, elsewhere.id, { name: "Theirs", key: "THR" });
    const theirs = await createDoc(outsider, otherProject.id, { title: "Their page" });
    await assert.rejects(pinChannelDoc(asra, room.id, { docId: theirs.id }), status(404)); // another workspace's page
  } finally {
    await db.workspace.delete({ where: { id: elsewhere.id } });
  }

  await assert.rejects(unpinChannelDoc(outsider, room.id, doc.id), status(403));
  assert.deepEqual(await unpinChannelDoc(bilal, room.id, doc.id), { unpinned: true }); // any member can tidy the list
  await assert.rejects(unpinChannelDoc(asra, room.id, doc.id), status(404));
});
