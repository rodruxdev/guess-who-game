import { defineConfig, devices } from "@playwright/test";

const ADDRESS = "http://localhost:4317/guess-who-game/";

/** Run it with `npm run test:e2e`, which keeps it from taking over the computer. */
export default defineConfig({
  testDir: "e2e",
  // One browser at a time: without a graphics card, each one draws the 3D board with the processor.
  workers: 1,
  timeout: 4 * 60_000,
  // Less than the limit of the job in CI, so there is time to save the report.
  globalTimeout: 15 * 60_000,
  // The computer may be slow. A wait ends as soon as the screen shows what it waits for.
  expect: { timeout: 30_000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: ADDRESS,
    locale: "en-US",
    actionTimeout: 30_000,
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run build && npm run preview -- --port 4317 --strictPort",
    url: ADDRESS,
    // A server left by someone else could have an older build.
    reuseExistingServer: false,
    timeout: 4 * 60_000,
  },
});
