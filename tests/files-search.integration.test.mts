import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, deleteMessage, joinChannel, listChannels, sendMessage } = await import("../src/features/chat/service");
const { attachmentHeaders, isPdf, saveAttachment, MAX_ATTACHMENT_SIZE_BYTES, TOO_LARGE } = await import("../src/lib/attachments");
const { searchWorkspace } = await import("../src/features/search/service");

// admin: workspace admin. asra and bilal: members. outsider: another workspace.
let admin: string, asra: string, bilal: string, outsider: string, workspaceId: string, otherWorkspaceId: string, generalId: string;
const users: string[] = [];
const uploads: string[] = [];
const nonce = randomUUID().slice(0, 6);

const attach = async (userId: string, channelId: string, name: string, contents = "file contents", type = "text/plain") => {
  const file = await saveAttachment(userId, workspaceId, new File([contents], name, { type }));
  uploads.push(file.id);
  const message = await sendMessage(userId, channelId, { body: `Sharing ${name}`, clientMessageId: randomUUID(), attachmentIds: [file.id] });
  return { file, message };
};
const kinds = async (userId: string, query: string, type: string) =>
  (await searchWorkspace(userId, workspaceId, { query })).filter(result => result.type === type).map(result => result.title);

before(async () => {
  for (const name of ["Admin Person", `Asra Quokka${nonce}`, "Bilal Ahmed", "Outsider"]) {
    users.push((await db.user.create({ data: { name, email: `synk-files-${randomUUID()}@example.test`, title: name === "Bilal Ahmed" ? `Designer${nonce}` : "" } })).id);
  }
  [admin, asra, bilal, outsider] = users;
  workspaceId = (await createWorkspace(admin, { name: "Files workspace" })).id;
  otherWorkspaceId = (await createWorkspace(outsider, { name: "Elsewhere" })).id;
  for (const id of [asra, bilal]) await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id } })).email);
  generalId = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  for (const id of [asra, bilal]) await joinChannel(id, generalId);
});

after(async () => {
  const keys = await db.attachment.findMany({ where: { id: { in: uploads } }, select: { storageKey: true } });
  await Promise.all(keys.map(({ storageKey }) => rm(join(process.cwd(), ".uploads", storageKey), { force: true })));
  await db.workspace.deleteMany({ where: { id: { in: [workspaceId, otherWorkspaceId] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("search finds files by name, only in channels you have joined", async () => {
  await attach(asra, generalId, `roadmap-${nonce}.pdf`);
  const secret = await createChannel(asra, workspaceId, { name: `secret-${nonce}`, type: "PRIVATE" });
  await attach(asra, secret.id, `salaries-${nonce}.xlsx`);

  assert.deepEqual(await kinds(bilal, `roadmap-${nonce}`, "file"), [`roadmap-${nonce}.pdf`]);
  assert.deepEqual(await kinds(bilal, `salaries-${nonce}`, "file"), []); // private channel Bilal is not in
  assert.deepEqual(await kinds(asra, `salaries-${nonce}`, "file"), [`salaries-${nonce}.xlsx`]);
  const [hit] = (await searchWorkspace(bilal, workspaceId, { query: `roadmap-${nonce}` })).filter(result => result.type === "file");
  assert.equal(hit.type === "file" && hit.snippet, `#general · Asra Quokka${nonce}`);
});

test("files in deleted messages are not found, and modifiers search messages only", async () => {
  const { message } = await attach(asra, generalId, `draft-${nonce}.txt`);
  await deleteMessage(asra, message.id);
  assert.deepEqual(await kinds(asra, `draft-${nonce}`, "file"), []);
  await attach(asra, generalId, `notes-${nonce}.txt`);
  assert.deepEqual(await kinds(asra, `notes-${nonce} in:#general`, "file"), []);
});

test("search finds people in this workspace by name, email or title", async () => {
  assert.deepEqual(await kinds(bilal, `quokka${nonce}`, "person"), [`Asra Quokka${nonce}`]);
  assert.deepEqual(await kinds(asra, `designer${nonce}`, "person"), ["Bilal Ahmed"]); // by title
  const email = (await db.user.findUniqueOrThrow({ where: { id: bilal } })).email!;
  assert.deepEqual(await kinds(asra, email, "person"), ["Bilal Ahmed"]);
  await assert.rejects(searchWorkspace(outsider, workspaceId, { query: `quokka${nonce}` }), (error: unknown) => (error as { status?: number }).status === 403);
  assert.deepEqual((await searchWorkspace(outsider, otherWorkspaceId, { query: `quokka${nonce}` })).filter(result => result.type === "person"), []);
});

test("only a real PDF is previewed in the browser", () => {
  const pdf = { fileName: "plan.pdf", mimeType: "application/pdf", size: 9 };
  assert.equal(isPdf(pdf, new TextEncoder().encode("%PDF-1.7\n")), true);
  assert.equal(isPdf(pdf, new TextEncoder().encode("<html><script>")), false); // HTML renamed to .pdf
  assert.equal(isPdf({ ...pdf, mimeType: "text/html" }, new TextEncoder().encode("%PDF-1.7\n")), false);
  assert.equal(attachmentHeaders(pdf, true)["Content-Type"], "application/pdf");
  assert.match(attachmentHeaders(pdf, true)["Content-Disposition"], /^inline/);
  assert.equal(attachmentHeaders(pdf)["Content-Type"], "application/octet-stream"); // without ?preview=1 it downloads
  assert.match(attachmentHeaders(pdf)["Content-Security-Policy"], /sandbox/);
});

test("uploads over the limit are refused with the limit in the message", async () => {
  assert.equal(MAX_ATTACHMENT_SIZE_BYTES, 25 * 1024 * 1024); // the default
  const big = new File([new Uint8Array(MAX_ATTACHMENT_SIZE_BYTES + 1)], "huge.bin");
  await assert.rejects(saveAttachment(asra, workspaceId, big), (error: unknown) => (error as Error).message === TOO_LARGE);
  assert.equal(TOO_LARGE, "Files can be up to 25 MB.");
});
