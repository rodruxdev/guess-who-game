import { defineConfig } from "vite";

/** The core goes inside the bundle, because Node can't run its source files. The npm packages stay outside. */
export default defineConfig({
  build: { ssr: "src/main.ts" },
});
