import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { pagePolicy } from "./policy.ts";

/** `npm run dev:server` uses 3000. The browser tests have their own server in another port. */
const SERVER = `http://127.0.0.1:${process.env.SERVER_PORT ?? 3000}`;

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pagePolicy()],
  base: "/guess-who-game/",
  // The server only accepts a page of its own address, so the browser must see one for both. The short form of
  // these, with only a text, would change the `Host` and break that.
  server: {
    proxy: {
      "/api": { target: SERVER },
      "/socket.io": { target: SERVER, ws: true },
    },
  },
  // The game, and the pages that are only a text. Each one is a file, so any hosting can open its address.
  build: {
    rolldownOptions: {
      // Or a page that only needs a number of the rules would get all of them. Importing the core does nothing by itself.
      treeshake: { moduleSideEffects: [{ test: /[\\/]packages[\\/]core[\\/]/, sideEffects: false }] },
      input: ["index.html", "privacy/index.html", "parents/index.html"].map((page) =>
        fileURLToPath(new URL(page, import.meta.url)),
      ),
    },
  },
  test: {
    // The browser tests in e2e have their own command.
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    // The styles are empty in the tests, except for one that reads their text.
    css: { include: [/\.css\?raw$/] },
  },
});
