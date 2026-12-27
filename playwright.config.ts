import { defineConfig, devices } from "@playwright/test";

const PORT = 3217, MOCK = 3218;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 8000 },
  fullyParallel: true,
  workers: 4,
  reporter: [["list"]],
  outputDir: "test-results",
  use: { baseURL: `http://localhost:${PORT}`, screenshot: "only-on-failure", channel: "chrome" /* the installed Chrome, so nothing is downloaded */ },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  // The site runs against a stand-in for OpenCode that replays recorded replies, so tests cost nothing.
  webServer: [
    { command: "npx tsx tests/e2e/mock-opencode.ts", port: MOCK, env: { MOCK_PORT: String(MOCK) }, reuseExistingServer: false },
    { command: `npx next build && npx next start -p ${PORT}`, port: PORT, timeout: 180_000, reuseExistingServer: false, env: { NEXT_DIST_DIR: ".next-test", OPENCODE_API_KEY: "test-only", OPENCODE_BASE_URL: `http://localhost:${MOCK}`, ALLOW_LOCAL_AI: "1", OPENCODE_LESSONS_PER_DAY: "1000", OPENCODE_DAILY_USD_LIMIT: "1", /* Every step that can pause does, so going on with one is tested. */ PAUSE_AFTER_MS: "-1" } },
  ],
});
