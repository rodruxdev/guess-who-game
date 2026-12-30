import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/guess-who-game/",
  // The server only accepts a page of its own address, so the browser must see one for both. The short form of
  // these, with only a text, would change the `Host` and break that.
  server: {
    proxy: {
      "/api": { target: "http://127.0.0.1:3000" },
      "/socket.io": { target: "http://127.0.0.1:3000", ws: true },
    },
  },
  test: {
    // The browser tests in e2e have their own command.
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
});
