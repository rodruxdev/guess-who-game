import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "apps/web",
      // Without a browser, because a server uses the core too.
      { test: { name: "@whox-that/core", root: "packages/core", environment: "node" } },
    ],
    coverage: {
      include: ["{apps,packages}/*/src/**/*.{ts,tsx}"],
      exclude: ["**/*.test.{ts,tsx}", "**/*.d.ts", "apps/web/src/test/**"],
    },
  },
});
