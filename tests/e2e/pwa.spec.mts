import { test, expect } from "@playwright/test";

test("Synk can be installed: manifest, icons and a service worker", async ({ page, request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = await manifest.json();
  expect([body.name, body.display, body.start_url]).toEqual(["Synk", "standalone", "/"]);
  for (const icon of body.icons as { src: string; type: string }[]) {
    const file = await request.get(icon.src);
    expect(file.ok()).toBe(true);
    expect(file.headers()["content-type"]).toBe(icon.type);
  }
  const worker = await request.get("/sw.js");
  expect(worker.headers()["content-type"]).toMatch(/javascript/);

  await page.goto("/login");
  await expect.poll(() => page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration("/"))), { timeout: 15_000 }).toBe(true);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest/);
});
