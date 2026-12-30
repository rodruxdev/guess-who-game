import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "apps/web",
      // Without a browser, because a server uses the core too.
      { test: { name: "@whox-that/core", root: "packages/core", environment: "node" } },
      // The tests in apps/server/test need Redis, so they have their own command.
      { test: { name: "@whox-that/server", root: "apps/server", environment: "node", include: ["{src,evals,play,reports}/**/*.test.ts"] } },
    ],
    coverage: {
      include: ["{apps,packages}/*/src/**/*.{ts,tsx}"],
      exclude: ["**/*.test.{ts,tsx}", "**/*.d.ts", "apps/web/src/test/**"],
    },
  },
});
