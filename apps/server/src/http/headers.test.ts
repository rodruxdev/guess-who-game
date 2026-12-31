import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "./index";

const apps: ReturnType<typeof createApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function start(isHttps?: boolean) {
  const app = createApp({ logLevel: "silent", parts: {}, isHttps });
  app.post("/fails", () => Promise.reject(new Error("no")));
  apps.push(app);
  return app;
}

/** The answers of the server have no page inside, so nothing in them may run, load or be shown in another page. */
const ALWAYS = {
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

describe("the headers of every answer", () => {
  it.each([
    ["one that goes well", { url: "/health" }, 200],
    ["an address that doesn't exist", { url: "/nothing" }, 404],
    ["an address that can't be read", { url: "/%zz" }, 400],
    ["another page", { method: "POST", url: "/fails", headers: { host: "game.test", origin: "https://other.test" } }, 400],
    ["a body that can't be read", { method: "POST", url: "/fails", headers: { "content-type": "application/json" }, body: "{" }, 400],
    ["a failure of the server", { method: "POST", url: "/fails" }, 500],
  ] as const)("are the safest ones: %s", async (_what, request, status) => {
    const response = await start().inject(request);

    expect(response.statusCode).toBe(status);
    expect(response.headers).toMatchObject(ALWAYS);
  });

  it("ask the browser to always use https, but only if people see an address with it", async () => {
    const headersOf = async (isHttps?: boolean) => (await start(isHttps).inject("/health")).headers;

    expect(await headersOf(true)).toMatchObject({ ...ALWAYS, "strict-transport-security": "max-age=31536000" });
    expect(await headersOf(false)).not.toHaveProperty("strict-transport-security");
    expect(await headersOf()).not.toHaveProperty("strict-transport-security");
  });
});
