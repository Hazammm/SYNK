import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const saved = { domain: process.env.INBOUND_EMAIL_DOMAIN, mailgun: process.env.MAILGUN_WEBHOOK_SIGNING_KEY, postmark: process.env.POSTMARK_INBOUND_SECRET };
const { db } = await import("../src/lib/db");
const { createWorkspace, addMember } = await import("../src/features/workspaces/service");
const { createChannel, joinChannel, listMessages, leaveChannel } = await import("../src/features/chat/service");
const email = await import("../src/features/chat/channel-email");

let admin: string, member: string, workspaceId: string;
const users: string[] = [];
const status = (code: number) => (error: unknown) => (error as { status?: number }).status === code;

before(async () => {
  for (const name of ["Admin Person", "Member Person"]) users.push((await db.user.create({ data: { name, email: `synk-mail-${randomUUID()}@example.test` } })).id);
  [admin, member] = users;
  workspaceId = (await createWorkspace(admin, { name: "Email workspace" })).id;
  await addMember(admin, workspaceId, (await db.user.findUniqueOrThrow({ where: { id: member } })).email);
});

after(async () => {
  Object.assign(process.env, { INBOUND_EMAIL_DOMAIN: saved.domain ?? "", MAILGUN_WEBHOOK_SIGNING_KEY: saved.mailgun ?? "", POSTMARK_INBOUND_SECRET: saved.postmark ?? "" });
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("email into a channel is hidden until the domain and a provider secret are set", async () => {
  Object.assign(process.env, { INBOUND_EMAIL_DOMAIN: "", MAILGUN_WEBHOOK_SIGNING_KEY: "", POSTMARK_INBOUND_SECRET: "" });
  assert.equal(email.inboundEmailDomain(), null);
  const channel = await createChannel(admin, workspaceId, { name: `mail-off-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  assert.equal((await email.getChannelEmail(admin, channel.id)).available, false);
  await assert.rejects(email.setChannelEmail(admin, channel.id, { enabled: true }), status(503));
});

test("signatures: Mailgun HMAC with a fresh timestamp, Postmark basic auth", () => {
  Object.assign(process.env, { MAILGUN_WEBHOOK_SIGNING_KEY: "mg-key", POSTMARK_INBOUND_SECRET: "pm-secret" });
  const now = Date.now(), timestamp = String(Math.floor(now / 1000)), token = "abc";
  const signature = createHmac("sha256", "mg-key").update(timestamp + token).digest("hex");
  assert.equal(email.validMailgunSignature({ timestamp, token, signature }, now), true);
  assert.equal(email.validMailgunSignature({ timestamp, token, signature: "0".repeat(64) }, now), false);
  assert.equal(email.validMailgunSignature({ timestamp, token, signature }, now + 60 * 60_000), false); // too old
  assert.equal(email.validPostmarkAuth(`Basic ${Buffer.from("synk:pm-secret").toString("base64")}`), true);
  assert.equal(email.validPostmarkAuth(`Basic ${Buffer.from("synk:wrong").toString("base64")}`), false);
  assert.equal(email.validPostmarkAuth(null), false);
});

test("an email to the channel's address is posted once, and stops when the owner leaves", async () => {
  Object.assign(process.env, { INBOUND_EMAIL_DOMAIN: "in.example.test", MAILGUN_WEBHOOK_SIGNING_KEY: "mg-key" });
  const channel = await createChannel(admin, workspaceId, { name: `support-${randomUUID().slice(0, 6)}`, type: "PUBLIC" });
  await joinChannel(member, channel.id);
  await assert.rejects(email.setChannelEmail(member, channel.id, { enabled: true }), status(403));
  const { address } = await email.setChannelEmail(admin, channel.id, { enabled: true });
  assert.match(address!, /^[a-f0-9]{18}@in\.example\.test$/);
  assert.equal((await email.getChannelEmail(member, channel.id)).address, address);

  const mail = { recipient: address!.toUpperCase(), from: "Customer <c@example.test>", subject: "Checkout is down", text: "Since 9am.", messageId: `<${randomUUID()}@example.test>` };
  await email.receiveEmail(mail);
  await email.receiveEmail(mail); // the provider retried
  const posted = (await listMessages(admin, channel.id, {})).messages.filter(message => message.viaApp === "Email");
  assert.equal(posted.length, 1);
  assert.match(posted[0].body, /Checkout is down/);
  await assert.rejects(email.receiveEmail({ ...mail, recipient: "000000000000000000@in.example.test" }), status(404));

  await leaveChannel(admin, channel.id);
  await assert.rejects(email.receiveEmail({ ...mail, messageId: "<other@example.test>" }), status(404));
});
