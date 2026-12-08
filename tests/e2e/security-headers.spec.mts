import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { createWorkspaceAs } from "./onboard";

nextEnv.loadEnvConfig(process.cwd(), true);
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database before running browser tests.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const { db } = await import("../../src/lib/db");
let testEmail = "";

test.afterEach(async () => {
  const user = testEmail ? await db.user.findUnique({ where: { email: testEmail }, select: { id: true } }) : null;
  if (user) {
    const workspaces = (await db.workspace.findMany({ where: { createdById: user.id }, select: { id: true } })).map(workspace => workspace.id);
    await db.channel.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
});

test("pages send HSTS and a Content-Security-Policy; API responses keep their own", async ({ request }) => {
  const page = await request.get("/login");
  expect(page.headers()["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
  const policy = page.headers()["content-security-policy"] ?? "";
  for (const rule of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) expect(policy).toContain(rule);
  expect(policy).not.toContain("unsafe-eval");

  const api = await request.get("/api/health");
  expect(api.headers()["content-security-policy"]).toBeUndefined();
});

// Every screen loads with nothing blocked by the policy: chat (with live updates), board, docs, time, settings and Synk AI.
test("the main screens load with no Content-Security-Policy violations", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { cspViolations: string[] }).cspViolations = [];
    document.addEventListener("securitypolicyviolation", event => {
      (window as unknown as { cspViolations: string[] }).cspViolations.push(`${event.violatedDirective} ${event.blockedURI} at ${location.pathname} from ${event.sourceFile}:${event.lineNumber}`);
    });
  });
  const violations: string[] = [];
  page.on("console", message => { if (/Content Security Policy/i.test(message.text())) violations.push(message.text()); });
  const collect = async () => violations.push(...await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations));

  await page.goto("/");
  await collect();
  const nonce = randomUUID().slice(0, 8);
  testEmail = `csp-${nonce}@example.test`;
  await createWorkspaceAs(page, { name: "Policy QA", email: testEmail, workspaceName: `Policy QA ${nonce}` });
  const base = new URL(page.url()).pathname.replace(/\/(overview|settings).*$/, "");

  await page.goto(`${base}/chat`);
  const box = page.getByLabel("Message", { exact: true }).filter({ visible: true });
  await box.fill(`Policy check ${nonce}`);
  await page.getByRole("button", { name: "Send message", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("log", { name: "Channel messages" }).filter({ visible: true }).getByText(`Policy check ${nonce}`)).toBeVisible();
  await collect();
  for (const path of ["board", "docs", "time", "settings"]) {
    await page.goto(`${base}/${path}`);
    await page.waitForLoadState("networkidle");
    await collect();
  }
  await page.getByRole("button", { name: "Synk AI", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Synk AI assistant" })).toBeVisible();
  await collect();

  expect(violations).toEqual([]);
});
