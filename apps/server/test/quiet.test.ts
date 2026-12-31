import { setTimeout as wait } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { endAll } from "./browser";
import { FINE, health, healthBecomes, redisCable, redisCli, startedServer, startServer, WITHOUT_REDIS } from "./servers";

/** The other files leave games there. */
beforeAll(() => redisCli("FLUSHALL"));
afterAll(endAll);

/** Many services for Redis charge each command, or give some for free each month. */
describe.concurrent("a server without players", { timeout: 120_000 }, () => {
  it("sends less than 250,000 commands a month, also if somebody asks for its health all the time", async () => {
    const cable = await redisCable();
    const server = await startedServer({ REDIS_URL: cable.url });
    // The first look at the outbox. The next ones are every 5 minutes.
    await wait(32_000);
    const { length } = cable.commands;

    for (let seconds = 0; seconds < 60; seconds++) {
      expect(await health(server)).toEqual(FINE);
      await wait(1_000);
    }

    const sent = cable.commands.slice(length);
    expect(new Set(sent)).toEqual(new Set(["PING", "SET"]));
    // In a minute, 250,000 a month are 5.8.
    expect(sent.length).toBeLessThanOrEqual(5);
  });

  it("notices by itself that Redis doesn't answer, and makes new connections", async () => {
    const cable = await redisCable();
    const server = await startedServer({ REDIS_URL: cable.url });

    cable.silence();

    await healthBecomes(server, WITHOUT_REDIS, 40_000);
    await vi.waitFor(() => expect(server.output.logs).toContain('"reason":"silence"'), { timeout: 10_000 });
    cable.answer();
    await healthBecomes(server, FINE, 50_000);
  });

  it("leaves a new connection that Redis never answers, and makes another one", async () => {
    const cable = await redisCable({ isSilent: true });
    const server = await startServer({ REDIS_URL: cable.url });
    await cable.connected;
    await healthBecomes(server, WITHOUT_REDIS);
    cable.answer();

    await healthBecomes(server, FINE, 50_000);
    expect(server.output.logs).toContain("Redis doesn't answer");
  });
});
