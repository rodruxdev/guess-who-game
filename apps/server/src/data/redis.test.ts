import { once } from "node:events";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { createRedis } from "./index";

it("says why Redis doesn't answer once for each reason and connection, and never with the password", async () => {
  const front = createServer((socket) => {
    socket.on("error", () => undefined);
    // To each command, such as the password.
    socket.on("data", () => socket.write("-WRONGPASS invalid password SECRET\r\n"));
  }).listen(0, "127.0.0.1");
  await once(front, "listening");
  const { port } = front.address() as AddressInfo;
  front.close();
  const logs: object[] = [];
  const log = { info: () => undefined, error: (details: object) => void logs.push(details) };
  const redis = createRedis(`redis://:SECRET@127.0.0.1:${port}`);
  /** Both connections say it, in any order. */
  const saidByBoth = (reason: string): unknown =>
    expect.arrayContaining(["commands", "announcements"].map((use) => ({ use, reason })));

  redis.connect(log);
  await vi.waitFor(() => expect(logs).toEqual(saidByBoth("ECONNREFUSED")));
  let tries = 0;
  front.on("connection", () => tries++).listen(port, "127.0.0.1");
  await vi.waitFor(() => expect(logs).toEqual(saidByBoth("WRONGPASS")), { timeout: 4_000 });
  const triesBefore = tries;
  await vi.waitFor(() => expect(tries).toBeGreaterThan(triesBefore + 1), { timeout: 4_000 });

  expect(logs).toHaveLength(4);
  expect(JSON.stringify(logs)).not.toContain("SECRET");
  await redis.close();
  front.close();
}, 10_000);

it.each(["redis", "rediss"])("enters a Redis online with %s:, a user and a password", async (protocol) => {
  let received = Buffer.alloc(0);
  const front = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.on("data", (part) => {
      received = Buffer.concat([received, part]);
      socket.destroy();
    });
  }).listen(0, "127.0.0.1");
  await once(front, "listening");
  const { port } = front.address() as AddressInfo;
  const redis = createRedis(`${protocol}://ana:p%40ss@localhost:${port}`);

  redis.connect({ info: () => undefined, error: () => undefined });
  await vi.waitFor(() => expect(received.length).toBeGreaterThan(0));

  const text = received.toString("latin1");
  if (protocol === "redis") expect(text).toContain("AUTH\r\n$3\r\nana\r\n$4\r\np@ss\r\n");
  else {
    // The start of TLS, with the name of the server in clear, and nothing else.
    expect([...received.subarray(0, 2)]).toEqual([0x16, 0x03]);
    expect(text).toContain("localhost");
    expect(text).not.toMatch(/AUTH|ana|p@ss/);
  }
  await redis.close();
  front.close();
});
