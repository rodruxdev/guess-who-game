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
