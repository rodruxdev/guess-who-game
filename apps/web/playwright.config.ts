import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { EMAIL_PORT } from "./e2e/email";

const ADDRESS = "http://localhost:4317/guess-who-game/";
/** From scripts/with-stores.js, with the `DATABASE_URL`. */
const { REDIS_PORT = "", SERVER_PORT = "" } = process.env;
/** A server left by someone else could have an older build. */
const NEW = { reuseExistingServer: false, timeout: 4 * 60_000 };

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
  // One after the other, in this order.
  webServer: [
    {
      ...NEW,
      command: "npm run build --workspace=@whox-that/server && node apps/server/dist/main.js",
      cwd: fileURLToPath(new URL("../..", import.meta.url)),
      // Without the key and the monitoring that the terminal may have: the first one costs money.
      env: {
        PORT: SERVER_PORT,
        REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}`,
        // The address of the browser, where the links of the emails go.
        PUBLIC_URL: new URL(ADDRESS).origin,
        EMAIL_URL: `smtp://127.0.0.1:${EMAIL_PORT}`,
        EMAIL_FROM: "The game <game@example.com>",
        OPENAI_API_KEY: "",
        OTEL_EXPORTER_OTLP_ENDPOINT: "",
      },
      url: `http://127.0.0.1:${SERVER_PORT}/health`,
    },
    { ...NEW, command: "npm run build && npm run preview -- --port 4317 --strictPort", url: ADDRESS },
  ],
});
