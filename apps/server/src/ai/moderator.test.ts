import { afterEach, describe, expect, it, vi } from "vitest";
import { createModerator } from "./index";
import { breaks, fails, fakeOpenAi, isSilent, KEY, moderates, neverEnds, says } from "./testing";

const TEXT = "SECRET words";

function start(...replies: Parameters<typeof fakeOpenAi>) {
  const { fetch, requests } = fakeOpenAi(...replies);
  const logs: object[] = [];
  const log = { error: (details: object, message: string) => void logs.push({ ...details, message }) };
  return { mayBeOffensive: createModerator({ apiKey: KEY, log, fetch }), requests, logs };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("a text", () => {
  it("may be offensive if OpenAI says so", async () => {
    const { mayBeOffensive, requests, logs } = start(
      () => moderates(true),
      () => moderates(false),
    );

    expect([await mayBeOffensive(TEXT), await mayBeOffensive("Is it bald?")]).toEqual([true, false]);

    const model = "omni-moderation-latest";
    expect(requests).toEqual([
      { model, input: TEXT },
      { model, input: "Is it bald?" },
    ]);
    expect(logs).toEqual([]);
  });

  it("with half an emoji is also checked", async () => {
    const { mayBeOffensive, requests } = start(() => moderates(true));

    expect(await mayBeOffensive(`${TEXT} \ud83d`)).toBe(true);

    expect(requests).toMatchObject([{ input: `${TEXT} \ufffd` }]);
  });
});

describe("when OpenAI fails", () => {
  it.each([
    ["malformed", () => says({ flagged: true })],
    ["malformed", () => new Response("<html>", { headers: { "content-type": "text/html" } })],
    ["rate_limited", () => fails(429, TEXT)],
    ["server_error", () => fails(500, TEXT)],
    ["unauthorized", () => fails(401, `Incorrect API key provided: ${KEY}`)],
    ["bad_request", () => fails(400, TEXT)],
    ["no_connection", () => Promise.reject(new TypeError(`fetch failed: ${TEXT}`))],
    ["no_connection", breaks],
  ])("a text goes on, and the log only has the code %s", async (reason, reply) => {
    const { mayBeOffensive, requests, logs } = start(reply);

    expect(await mayBeOffensive(TEXT)).toBe(false);

    expect(requests).toHaveLength(1);
    expect(logs).toEqual([{ reason, message: "OpenAI doesn't check the messages" }]);
  });

  it("the log says it once, until it works again", async () => {
    const { mayBeOffensive, logs } = start(
      () => fails(500, TEXT),
      () => fails(429, TEXT),
      () => moderates(false),
      () => fails(429, TEXT),
      () => fails(500, TEXT),
    );

    vi.useFakeTimers({ toFake: ["Date"] });
    for (let times = 0; times < 5; times++) {
      expect(await mayBeOffensive(TEXT)).toBe(false);
      vi.setSystemTime(Date.now() + 10_000);
    }

    expect(logs).toMatchObject([{ reason: "server_error" }, { reason: "rate_limited" }]);
  });

  it("nobody asks it again for 10 seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { mayBeOffensive, requests } = start(
      () => fails(500, TEXT),
      () => moderates(true),
    );
    const failedAt = Date.now();
    expect(await mayBeOffensive(TEXT)).toBe(false);

    vi.setSystemTime(failedAt + 9_999);
    expect(await mayBeOffensive(TEXT)).toBe(false);
    expect(requests).toHaveLength(1);

    vi.setSystemTime(failedAt + 10_000);
    expect(await mayBeOffensive(TEXT)).toBe(true);
  });

  it.each([
    ["never answers", (_request: unknown, signal: AbortSignal) => isSilent(signal)],
    ["never ends its answer", neverEnds],
  ])("because it %s, a text waits 2 seconds", async (_what, reply) => {
    vi.useFakeTimers();
    const { mayBeOffensive, logs } = start(reply);
    const answered = vi.fn();

    void mayBeOffensive(TEXT).then(answered);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(answered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);

    expect(answered).toHaveBeenCalledWith(false);
    expect(logs).toMatchObject([{ reason: "timeout" }]);
  });
});
