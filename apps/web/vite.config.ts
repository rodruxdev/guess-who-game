import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** `npm run dev:server` uses 3000. The browser tests have their own server in another port. */
const SERVER = `http://127.0.0.1:${process.env.SERVER_PORT ?? 3000}`;

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/guess-who-game/",
  // The server only accepts a page of its own address, so the browser must see one for both. The short form of
  // these, with only a text, would change the `Host` and break that.
  server: {
    proxy: {
      "/api": { target: SERVER },
      "/socket.io": { target: SERVER, ws: true },
    },
  },
  test: {
    // The browser tests in e2e have their own command.
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
});
