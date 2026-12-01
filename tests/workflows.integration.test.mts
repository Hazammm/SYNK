import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, joinChannel, listChannels, listMessages, sendMessage } = await import("../src/features/chat/service");
const { createProject, getProject } = await import("../src/features/projects/service");
const { createRule, deleteRule, fillTemplate, listRules, setRuleEnabled } = await import("../src/features/workflows/service");

let admin: string, asra: string, workspaceId: string, generalId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
// Rules run in the background after a message is sent; wait for their effect.
async function eventually<T>(check: () => Promise<T | undefined | null | false>, ms = 5_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error("Timed out waiting for the workflow to run.");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

before(async () => {
  for (const name of ["Admin Person", "Asra Khan"]) users.push((await db.user.create({ data: { name, email: `synk-flows-${randomUUID()}@example.test` } })).id);
  [admin, asra] = users;
  workspaceId = (await createWorkspace(admin, { name: "Workflow workspace" })).id;
  await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id: asra } })).email);
  generalId = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  await joinChannel(asra, generalId);
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("templates fill in the author and the message", () => {
  assert.equal(fillTemplate("{author} reported: {text}", { author: "Asra", text: "outage" }), "Asra reported: outage");
});

test("a keyword in a channel posts a message elsewhere, once, and never loops", async () => {
  const incidents = await createChannel(admin, workspaceId, { name: `incidents-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await assert.rejects(createRule(asra, workspaceId, { action: "POST_MESSAGE", name: "x", channelId: generalId, keyword: "outage", targetChannelId: incidents.id, text: "x" }), status(403));
  await createRule(admin, workspaceId, { action: "POST_MESSAGE", name: "Outage alert", channelId: generalId, keyword: "Outage", targetChannelId: incidents.id, text: "{author} reported: {text}" });
  // A rule on the target channel that would echo back, to prove workflow posts do not trigger rules.
  await createRule(admin, workspaceId, { action: "POST_MESSAGE", name: "Echo", channelId: incidents.id, keyword: "outage", targetChannelId: generalId, text: "echo {text}" });

  await sendMessage(asra, generalId, { body: "Big outage on the API", clientMessageId: randomUUID() });
  const posted = await eventually(async () => (await listMessages(admin, incidents.id, {})).messages.find(message => message.viaApp === "Workflow"));
  assert.equal(posted.body, "Asra Khan reported: Big outage on the API");
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal((await listMessages(admin, generalId, {})).messages.filter(message => message.viaApp === "Workflow").length, 0); // no echo
  assert.ok((await listRules(admin, workspaceId)).some(rule => rule.name === "Outage alert" && rule.lastRunAt));
});

test("a rule can create a ticket, and a turned-off rule does nothing", async () => {
  const project = await createProject(admin, workspaceId, { name: "Support", key: "SUP" });
  const boardId = (await getProject(admin, project.id)).boards[0].id;
  const { rule } = await createRule(admin, workspaceId, { action: "CREATE_TICKET", name: "Bug to ticket", channelId: generalId, keyword: "bug", boardId });
  assert.match((await listRules(admin, workspaceId)).find(item => item.id === rule.id)!.summary, /create a ticket on Support/);

  await sendMessage(asra, generalId, { body: "Found a bug in checkout", clientMessageId: randomUUID() });
  const ticket = await eventually(() => db.ticket.findFirst({ where: { projectId: project.id, title: "Found a bug in checkout" } }));
  assert.equal(ticket.reporterId, admin); // runs as the rule's creator

  await setRuleEnabled(admin, workspaceId, rule.id, { enabled: false });
  await sendMessage(asra, generalId, { body: "Another bug here", clientMessageId: randomUUID() });
  await new Promise(resolve => setTimeout(resolve, 800));
  assert.equal(await db.ticket.count({ where: { projectId: project.id } }), 1);

  await assert.rejects(setRuleEnabled(asra, workspaceId, rule.id, { enabled: true }), status(403));
  await deleteRule(admin, workspaceId, rule.id);
  await assert.rejects(deleteRule(admin, workspaceId, rule.id), status(404));
});
