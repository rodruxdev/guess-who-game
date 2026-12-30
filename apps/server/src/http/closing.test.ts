import { connect } from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./index";

/** The app with a route that answers only when the test says so. */
async function start() {
  const app = createApp({ logLevel: "silent", parts: {} });
  let finish: (answer: string) => void = () => {};
  let opened = () => {};
  const isOpen = new Promise<void>((resolve) => (opened = resolve));
  app.get("/slow", () => {
    opened();
    return new Promise<string>((resolve) => (finish = resolve));
  });
  app.post("/form", () => "received");
  await app.listen({ host: "127.0.0.1", port: 0 });
  const { port } = app.server.address() as AddressInfo;
  return { app, port, address: `http://127.0.0.1:${port}`, isOpen, finish: (answer: string) => finish(answer) };
}

it("a request has 30 seconds to arrive complete, with its body", async () => {
  const { app } = await start();

  // Node changes one time for the other if the first one is longer.
  expect([app.server.headersTimeout, app.server.requestTimeout]).toEqual([30_000, 30_000]);

  await app.close();
});

describe("closing the app", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers the open requests, and doesn't wait for their connections", async () => {
    const { app, address, isOpen, finish } = await start();
    const answer = fetch(`${address}/slow`);
    await isOpen;

    const closed = app.close();
    await expect(fetch(`${address}/health`)).rejects.toThrow();
    finish("done");

    expect(await (await answer).text()).toBe("done");
    await closed;
  });

  it.each([
    ["nothing", ""],
    ["half of the headers", "POST /form HTTP/1.1\r\nHost: x\r\n"],
    ["half of the body", "POST /form HTTP/1.1\r\nHost: x\r\nContent-Type: text/plain\r\nContent-Length: 9\r\n\r\nhalf"],
  ])("cuts at once a connection that has sent %s", { timeout: 3_000 }, async (_what, sent) => {
    const { app, port } = await start();
    const socket = connect(port, "127.0.0.1");
    socket.on("error", () => undefined);
    const cut = new Promise((resolve) => socket.on("close", resolve));
    await new Promise((resolve) => app.server.once("connection", resolve));
    socket.write(sent);
    await new Promise((resolve) => setTimeout(resolve, 100));

    await app.close();
    await cut;
  });

  it("cuts after 5 seconds a request that has no answer", async () => {
    const { app, address, isOpen } = await start();
    const answer = fetch(`${address}/slow`).then(
      () => "answered",
      () => "cut",
    );
    await isOpen;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let isClosed = false;

    const closed = app.close().then(() => (isClosed = true));
    await new Promise(setImmediate);
    await vi.advanceTimersByTimeAsync(4_999);
    await new Promise(setImmediate);
    expect(isClosed).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await closed;
    expect(await answer).toBe("cut");
  });
});
