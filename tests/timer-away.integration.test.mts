import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { encode } from "next-auth/jwt";
import { io as connect, type Socket } from "socket.io-client";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a migrated, disposable PostgreSQL database.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NEXTAUTH_SECRET ??= "integration-only-not-a-production-secret-123456789";
for (const name of ["MAILTRAP_HOST", "MAILTRAP_PORT", "MAILTRAP_USER", "MAILTRAP_PASS", "MAILTRAP_API_TOKEN", "MAIL_FROM", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) process.env[name] = "";
const { db } = await import("../src/lib/db");
const { createWorkspace } = await import("../src/features/workspaces/service");
const { attachRealtime } = await import("../src/server/socket");
const { realtime, setRealtime } = await import("../src/lib/realtime");

let nadia: string, workspaceId: string;
const users: string[] = [];

before(async () => {
  users.push((await db.user.create({ data: { name: "Nadia Admin", email: `synk-away-${randomUUID()}@example.test` } })).id);
  [nadia] = users;
  workspaceId = (await createWorkspace(nadia, { name: "Away workspace" })).id;
});

after(async () => {
  setRealtime(undefined);
  await db.workspace.deleteMany({ where: { id: workspaceId } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test("someone counts as gone only once their last tab closes, and a refresh brings them back", async () => {
  const http = createServer((_request, response) => response.end());
  await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
  const url = process.env.NEXTAUTH_URL = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
  const server = attachRealtime(http);
  const tabs: Socket[] = [];
  const openTab = async () => {
    const session = await db.loginSession.create({ data: { userId: nadia, expiresAt: new Date(Date.now() + 3_600_000) } });
    const token = await encode({ token: { sub: nadia, sessionId: session.id }, secret: process.env.NEXTAUTH_SECRET!, maxAge: 3600 });
    const tab = connect(url, { transports: ["websocket"], reconnection: false, extraHeaders: { Origin: url, Cookie: `next-auth.session-token=${token}` } });
    tabs.push(tab);
    await new Promise<void>((resolve, reject) => { tab.once("connect", resolve); tab.once("connect_error", reject); });
    return tab;
  };
  // Closes a tab and waits until the server has noticed.
  const closeTab = async (tab: Socket, left: number) => {
    tab.disconnect();
    for (let tries = 0; server.sockets.sockets.size !== left && tries < 500; tries++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(server.sockets.sockets.size, left);
  };
  const since = () => realtime()!.offlineSince!(nadia);
  try {
    const start = since()!;
    assert.ok(start <= Date.now()); // not seen yet, so gone since the server started
    const first = await openTab(), second = await openTab();
    assert.equal(since(), null);
    await closeTab(first, 1);
    assert.equal(since(), null);

    const closing = Date.now();
    await closeTab(second, 0);
    assert.ok(since()! >= closing && since()! <= Date.now());
    const refreshed = await openTab();
    assert.equal(since(), null);
    await closeTab(refreshed, 0);
    assert.ok(since()! > closing);
    assert.equal(realtime()!.offlineSince!("never-seen"), start);
  } finally {
    tabs.forEach(tab => tab.disconnect());
    await new Promise<void>(resolve => server.close(() => resolve()));
    setRealtime(undefined);
  }
});
