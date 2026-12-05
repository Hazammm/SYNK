import { test, expect } from "@playwright/test";

// The uptime monitor and Railway rely on this: public, uncached, and only "ok" when the database answers.
test("the health check reports ok without signing in, and is never cached", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(await response.json()).toEqual({ status: "ok" });
});
