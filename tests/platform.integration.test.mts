import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, joinChannel, listChannels, listMessages, sendMessage } = await import("../src/features/chat/service");
const platform = await import("../src/features/apps/platform");
const { GET: channelsRoute } = await import("../src/app/api/v1/channels/route");
const { POST: messagesRoute } = await import("../src/app/api/v1/messages/route");

// admin: workspace admin. asra: member. outsider: another workspace.
let admin: string, asra: string, outsider: string, workspaceId: string, otherWorkspaceId: string, generalId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

before(async () => {
  for (const name of ["Admin Person", "Asra Khan", "Outsider"]) {
    users.push((await db.user.create({ data: { name, email: `synk-platform-${randomUUID()}@example.test` } })).id);
  }
  [admin, asra, outsider] = users;
  workspaceId = (await createWorkspace(admin, { name: "Platform workspace" })).id;
  otherWorkspaceId = (await createWorkspace(outsider, { name: "Elsewhere" })).id;
  await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id: asra } })).email);
  generalId = (await listChannels(admin, workspaceId)).find(channel => channel.isDefault)!.id;
  await joinChannel(asra, generalId);
});

after(async () => {
  await db.workspace.deleteMany({ where: { id: { in: [workspaceId, otherWorkspaceId] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("API tokens: admins create them, the value is shown once, and only its hash is stored", async () => {
  await assert.rejects(platform.createApiToken(asra, workspaceId, { name: "CI" }), status(403));
  const { token } = await platform.createApiToken(admin, workspaceId, { name: "CI bot" });
  assert.match(token.value, /^synk_[A-Za-z0-9_-]{30,}$/);
  const stored = await db.apiToken.findUniqueOrThrow({ where: { id: token.id } });
  assert.notEqual(stored.tokenHash, token.value);
  assert.equal(JSON.stringify(await platform.listApiTokens(admin, workspaceId)).includes(token.value), false);
  await assert.rejects(platform.listApiTokens(asra, workspaceId), status(403));
});

test("the public API lists channels and posts messages labelled with the token's name", async () => {
  const { token } = await platform.createApiToken(admin, workspaceId, { name: "Deploy bot" });
  const channels = await channelsRoute(new Request("http://localhost/api/v1/channels", { headers: bearer(token.value) }));
  assert.equal(channels.status, 200);
  assert.ok((await channels.json()).channels.some((channel: { id: string }) => channel.id === generalId));

  const posted = await messagesRoute(new Request("http://localhost/api/v1/messages", {
    method: "POST", headers: { ...bearer(token.value), "content-type": "application/json" }, body: JSON.stringify({ channelId: generalId, text: "Deployed v1.2" }),
  }));
  assert.equal(posted.status, 201);
  const latest = (await listMessages(admin, generalId, {})).messages.at(-1)!;
  assert.deepEqual([latest.body, latest.viaApp], ["Deployed v1.2", "Deploy bot"]);

  const refused = await channelsRoute(new Request("http://localhost/api/v1/channels", { headers: bearer("synk_not_a_real_token_value_123456") }));
  assert.equal(refused.status, 401);
  assert.equal((await channelsRoute(new Request("http://localhost/api/v1/channels"))).status, 401);

  // A channel in another workspace, or one the creator is not in, looks missing.
  const theirs = (await listChannels(outsider, otherWorkspaceId)).find(channel => channel.isDefault)!.id;
  const row = await platform.authenticateApiToken(`Bearer ${token.value}`);
  await assert.rejects(platform.apiPostMessage(row, { channelId: theirs, text: "hi" }), status(404));

  // Deleting the token stops it at once.
  await platform.deleteApiToken(admin, workspaceId, token.id);
  await assert.rejects(platform.authenticateApiToken(`Bearer ${token.value}`), status(401));
});

test("a token stops working when its creator is no longer an admin", async () => {
  const { token } = await platform.createApiToken(admin, workspaceId, { name: "Temp" });
  await db.membership.update({ where: { workspaceId_userId: { workspaceId, userId: admin } }, data: { role: "MEMBER" } });
  try {
    await assert.rejects(platform.authenticateApiToken(`Bearer ${token.value}`), status(401));
  } finally {
    await db.membership.update({ where: { workspaceId_userId: { workspaceId, userId: admin } }, data: { role: "ADMIN" } });
  }
});

test("outgoing webhooks: public channels, public https addresses, signed deliveries, no loops", async () => {
  const secret = await createChannel(admin, workspaceId, { name: `ops-${randomUUID().slice(0, 6)}`, type: "PRIVATE" });
  await assert.rejects(platform.createOutgoingWebhook(admin, workspaceId, { name: "x", channelId: secret.id, url: "https://hooks.example.com/in" }), status(400));
  await assert.rejects(platform.createOutgoingWebhook(admin, workspaceId, { name: "x", channelId: generalId, url: "http://hooks.example.com/in" }), status(400));
  await assert.rejects(platform.createOutgoingWebhook(admin, workspaceId, { name: "x", channelId: generalId, url: "https://127.0.0.1/in" }), status(400));
  await assert.rejects(platform.createOutgoingWebhook(asra, workspaceId, { name: "x", channelId: generalId, url: "https://hooks.example.com/in" }), status(403));
  // Sent before the webhook exists, so the background delivery that sending starts has nothing to do.
  const message = await sendMessage(asra, generalId, { body: "Ship it", clientMessageId: randomUUID() });
  await new Promise(resolve => setTimeout(resolve, 500));
  const { webhook } = await platform.createOutgoingWebhook(admin, workspaceId, { name: "Archive", channelId: generalId, url: "https://hooks.example.com/in" });

  const calls: Array<{ url: string; body: string; signature: string | null }> = [];
  const send = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body), signature: new Headers(init?.headers).get("x-synk-signature") });
    return new Response("ok", { status: 202 });
  }) as typeof fetch;
  await platform.deliverOutgoing(message, send, async () => ["93.184.216.34"]);
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].body);
  assert.deepEqual([body.event, body.message.text, body.message.author, body.channel.name], ["message", "Ship it", "Asra Khan", "general"]);
  assert.equal(calls[0].signature, `sha256=${createHmac("sha256", webhook.secret).update(calls[0].body).digest("hex")}`);
  assert.equal((await db.outgoingWebhook.findUniqueOrThrow({ where: { id: webhook.id } })).lastStatus, 202);

  // A host that now resolves to a private address is skipped; app posts and thread replies are not sent.
  await platform.deliverOutgoing(message, send, async () => ["10.0.0.5"]);
  await platform.deliverOutgoing({ ...message, viaApp: "Deploy bot" }, send, async () => ["93.184.216.34"]);
  await platform.deliverOutgoing({ ...message, threadRootId: message.id }, send, async () => ["93.184.216.34"]);
  assert.equal(calls.length, 1);
  assert.equal((await db.outgoingWebhook.findUniqueOrThrow({ where: { id: webhook.id } })).lastStatus, 0);

  await platform.deleteOutgoingWebhook(admin, workspaceId, webhook.id);
  assert.deepEqual(await platform.listOutgoingWebhooks(admin, workspaceId), []);
});
