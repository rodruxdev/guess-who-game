import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./index";

const fine = () => Promise.resolve();
const failing = () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.7:6379"));
const hanging = () => new Promise<void>(() => undefined);

const health = (parts: Record<string, () => Promise<unknown>>) =>
  createApp({ logLevel: "silent", parts }).inject("/health");

describe("GET /health", () => {
  it("answers 200 when every part works", async () => {
    const response = await health({ redis: fine });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("answers 503 with only the name of the part that fails", async () => {
    const response = await health({ redis: failing, other: fine });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "unavailable", failing: ["redis"] });
  });

  describe("when a part doesn't answer", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("waits 1 second and answers 503", async () => {
      const app = createApp({ logLevel: "silent", parts: { redis: hanging } });
      await app.ready();
      let status: number | undefined;
      const response = app.inject("/health").then((result) => {
        status = result.statusCode;
        return result;
      });
      // The request reaches the route.
      await new Promise(setImmediate);

      await vi.advanceTimersByTimeAsync(999);
      await new Promise(setImmediate);
      expect(status).toBeUndefined();

      await vi.advanceTimersByTimeAsync(1);
      expect((await response).statusCode).toBe(503);
      expect((await response).json()).toEqual({ status: "unavailable", failing: ["redis"] });
    });
  });
});
