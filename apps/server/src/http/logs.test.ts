import { connect } from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "./index";

const VISITOR = "203.0.113.9";

/** The app with a private route, and every line it logs at the most detailed level. */
function start(redis = () => Promise.resolve()) {
  const lines: string[] = [];
  const app = createApp({
    logLevel: "trace",
    logTo: { write: (line) => void lines.push(line) },
    parts: { redis },
  });
  app.post("/api/rooms/:code", () => ({ joined: true }));
  app.get("/api/rooms/:code/broken", () => {
    throw Object.assign(new TypeError("SECRET is broken"), { code: "BROKEN", room: "SECRET" });
  });
  app.get("/api/rooms/:code/twice", async (_request, reply) => {
    await reply.send("first");
    void reply.send("second");
  });
  apps.push(app);
  return { app, lines, logs: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

const apps: ReturnType<typeof createApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function expectNothingPrivate(lines: string[]) {
  const all = lines.join("");
  expect(all).not.toContain("SECRET");
  expect(all).not.toContain(VISITOR);
}

describe("the logs of the requests", () => {
  it("have one line with the method, the route, the status and the time, and nothing private", async () => {
    const { app, lines, logs } = start();

    await app.inject({
      method: "POST",
      url: "/api/rooms/SECRET?name=SECRET",
      headers: { cookie: "session=SECRET", "user-agent": "SECRET" },
      payload: { nickname: "SECRET" },
      remoteAddress: VISITOR,
    });

    expect(logs()).toEqual([
      expect.objectContaining({
        method: "POST",
        route: "/api/rooms/:code",
        status: 200,
        ms: expect.any(Number) as number,
        msg: "request",
      }),
    ]);
    expectNothingPrivate(lines);
  });

  it("don't repeat an address that doesn't exist", async () => {
    const { app, lines, logs } = start();

    await app.inject({ url: "/api/SECRET", remoteAddress: VISITOR });

    expect(logs()).toEqual([expect.objectContaining({ method: "GET", route: "unknown", status: 404 })]);
    expectNothingPrivate(lines);
  });

  it("don't repeat a body that can't be read", async () => {
    const { app, lines, logs } = start();

    await app.inject({
      method: "POST",
      url: "/api/rooms/SECRET",
      headers: { "content-type": "application/json" },
      payload: "{SECRET",
    });

    expect(logs()).toEqual([expect.objectContaining({ route: "/api/rooms/:code", status: 400 })]);
    expectNothingPrivate(lines);
  });

  it("say where the server failed, without the text of the error", async () => {
    const { app, lines, logs } = start();

    await app.inject("/api/rooms/SECRET/broken");

    expect(logs()).toEqual([
      expect.objectContaining({
        level: 50,
        route: "/api/rooms/:code/broken",
        err: {
          type: "TypeError",
          code: "BROKEN",
          message: "(hidden)",
          stack: expect.stringContaining("logs.test.ts") as string,
        },
      }),
      expect.objectContaining({ route: "/api/rooms/:code/broken", status: 500 }),
    ]);
    expectNothingPrivate(lines);
  });

  it("don't have the address when a route answers twice", async () => {
    const { app, lines, logs } = start();

    await app.inject("/api/rooms/SECRET/twice");

    expect(logs()).toContainEqual(
      expect.objectContaining({
        route: "/api/rooms/:code/twice",
        err: expect.objectContaining({ code: "FST_ERR_REP_ALREADY_SENT" }) as object,
      }),
    );
    expectNothingPrivate(lines);
  });

  it("don't have what arrives in a request that isn't HTTP", async () => {
    const { app, lines, logs } = start();
    await app.listen({ host: "127.0.0.1", port: 0 });
    const { port } = app.server.address() as AddressInfo;

    await new Promise((resolve) => {
      const socket = connect(port, "127.0.0.1", () => socket.write("GET /api/rooms/SECRET\r\nSECRET\r\n\r\n"));
      socket.on("close", resolve).resume();
    });

    // By default, the error has all that arrived, as a list of bytes.
    const { err } = logs().find(({ msg }) => msg === "client error") ?? {};
    expect(err).toEqual({
      type: "Error",
      code: expect.stringMatching(/^HPE_/) as string,
      message: "(hidden)",
      stack: "",
    });
    expectNothingPrivate(lines);
  });
});

describe("the logs of /health", () => {
  it("have nothing when it is fine", async () => {
    const { app, lines } = start();

    await app.inject("/health");

    expect(lines).toEqual([]);
  });

  it("have a line when something fails", async () => {
    const { app, logs } = start(() => Promise.reject(new Error("no")));

    await app.inject("/health");

    expect(logs()).toEqual([expect.objectContaining({ route: "/health", status: 503 })]);
  });
});
