import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e", fullyParallel: false, workers: 1, timeout: 180_000,
  // Cold development routes compile on demand, especially on Windows.
  expect: { timeout: 15_000 },
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure", screenshot: "only-on-failure",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] : [] } },
  // The server reads each visitor's address from X-Real-IP, as on Railway, so tests can act as separate visitors
  // and the whole suite does not share one sign-up rate limit.
  webServer: { command: process.env.E2E_SERVER_COMMAND ?? "npm run dev", url: process.env.E2E_BASE_URL ?? "http://localhost:3000", reuseExistingServer: !process.env.CI, timeout: 120_000, env: { CLIENT_IP_HEADER: "x-real-ip" } },
});
