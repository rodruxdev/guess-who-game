import { askRival } from "@whox-that/core/rival";
import { BRAM, contextFor, MIRA, play, startedWith } from "@whox-that/core/rival/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  breaks,
  createFakeRival,
  fails,
  isCut,
  isSilent,
  KEY,
  PERSON_CODE,
  refuses,
  says,
  saysWithUsage,
} from "./testing";

const QUESTION = "Does she have a wooden spoon?";
const TEXT = "Yes, a very old spoon.";
const state = play(startedWith("player", { player: BRAM.id, rival: MIRA.id }), [
  "player",
  { type: "ask", text: QUESTION },
]);
const good = { reply: { type: "answer", meaning: "yes", text: TEXT } };

/** A 429 with the code that OpenAI gives in it, and a type that can be more general. */
const tooMany = (code: string, type = code) => () =>
  Response.json({ error: { message: QUESTION, type, code } }, { status: 429 });

/** Only the beginning of a reply. Like the real `fetch`, the rest fails when the caller stops. */
const startsToSay = (signal: AbortSignal) =>
  new Response(
    new ReadableStream({
      start(body) {
        body.enqueue(new TextEncoder().encode('{"id":"resp_1","output":['));
        signal.addEventListener("abort", () => body.error(new DOMException("Aborted", "AbortError")), { once: true });
      },
    }),
    { headers: { "content-type": "application/json" } },
  );

/** Runs `answer` and returns the text of its error. */
async function failureWith(
  reply: Parameters<typeof createFakeRival>[0][0],
  signal = new AbortController().signal,
) {
  const fake = createFakeRival([reply]);
  const error = await fake.rival.answer({ ...contextFor(state), signal }).then(
    () => new Error("It didn't fail"),
    (error: Error) => error,
  );
  return { ...fake, error };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the numbers of a call", () => {
  it("have the time, the tokens and the cost, and no text", async () => {
    const usage = { input: 1_000_000, cached: 200_000, written: 400_000, output: 100_000 };
    const { rival, calls } = createFakeRival([() => says(good, usage)]);

    await rival.answer(contextFor(state));

    expect(calls).toEqual([
      {
        job: "answer",
        model: "gpt-6-luna",
        promptVersion: expect.any(String) as string,
        ms: expect.any(Number) as number,
        tokens: { input: 1_000_000, cached: 200_000, cacheWrites: 400_000, output: 100_000 },
        // 400,000 at $0.10, 200,000 at $0.01, 400,000 at $0.125 and 100,000 at $0.50 for each million.
        costUsd: expect.closeTo(0.04 + 0.002 + 0.05 + 0.05, 10) as number,
        mostUsd: expect.any(Number) as number,
        result: "ok",
      },
    ]);
  });

  it("have the most that it can cost: a token for each byte of the request, and all the output", async () => {
    const { rival, calls, requests } = createFakeRival([() => says(good)]);

    await rival.answer(contextFor(state));

    const bytes = Buffer.byteLength(JSON.stringify(requests[0]));
    expect(calls[0]?.mostUsd).toBeCloseTo((bytes * 0.125 + 4_000 * 0.5) / 1_000_000, 12);
  });

  it("count what OpenAI doesn't tell as the most expensive", async () => {
    const usage = { input_tokens: 1_000_000, output_tokens: 0 };
    const { rival, calls } = createFakeRival([
      () => saysWithUsage(good, usage),
      () => saysWithUsage(good, { ...usage, input_tokens_details: { cached_tokens: 200_000 } }),
      () => saysWithUsage(good, { ...usage, input_tokens_details: { cache_write_tokens: null } }),
    ]);

    for (let i = 0; i < 3; i++) await rival.answer(contextFor(state));

    expect(calls.map(({ tokens }) => tokens)).toEqual([
      { input: 1_000_000, cached: 0, cacheWrites: 1_000_000, output: 0 },
      { input: 1_000_000, cached: 200_000, cacheWrites: 800_000, output: 0 },
      { input: 1_000_000, cached: 0, cacheWrites: 1_000_000, output: 0 },
    ]);
    [0.125, 0.002 + 0.1, 0.125].forEach((cost, i) => expect(calls[i]?.costUsd).toBeCloseTo(cost, 10));
  });

  it.each([
    ["nothing", undefined],
    ["no input", { output_tokens: 10 }],
    ["no output", { input_tokens: 10 }],
    ["something else", { input_tokens: "10", output_tokens: 10 }],
    [
      "numbers that don't add up",
      { input_tokens: 10, output_tokens: 10, input_tokens_details: { cached_tokens: 8, cache_write_tokens: 8 } },
    ],
  ])("say that the cost isn't known when a good reply has %s about its tokens", async (_what, usage) => {
    const { rival, calls } = createFakeRival([() => saysWithUsage(good, usage)]);

    expect(await rival.answer(contextFor(state))).toEqual({ type: "answer", text: TEXT });

    expect(calls).toMatchObject([{ result: "ok", tokens: null, costUsd: null }]);
    expect(calls[0]?.mostUsd).toBeGreaterThan(0.002);
  });

  it("need a known price before the first call", () => {
    expect(() => createFakeRival([() => says(good)], { model: "gpt-0" })).toThrow("gpt-0 has no price");
  });
});

describe("the code of the person", () => {
  const named = { reply: { type: "answer", meaning: "yes", text: "Mira!" } };
  const asked = play(startedWith("rival", { player: BRAM.id, rival: MIRA.id }), ["rival", { type: "ask", text: QUESTION }], [
    "player",
    { type: "answer", text: "Yes" },
  ]);
  const over = play(asked, ["player", { type: "abandon" }]);

  it("goes with every request, also with the second one after a reply with the name", async () => {
    const { rival, requests } = createFakeRival([() => says(named)]);

    await expect(rival.answer(contextFor(state))).rejects.toThrow("named_character");
    await expect(rival.playTurn(contextFor(asked))).rejects.toThrow("malformed");
    await expect(rival.findMismatches(contextFor(over))).rejects.toThrow("malformed");

    expect(requests.map((request) => request.safety_identifier)).toEqual(Array(4).fill(PERSON_CODE));
  });

  it("isn't in what the model reads", async () => {
    const { rival, requests } = createFakeRival([() => says(good)]);

    await rival.answer(contextFor(state));

    expect(JSON.stringify(requests[0]?.input)).not.toContain(PERSON_CODE);
  });
});

describe("a call that fails", () => {
  it.each([
    ["malformed", () => says({ reply: { type: "answer", text: TEXT } })],
    ["malformed", () => says("hello")],
    ["malformed", () => new Response("<html>", { headers: { "content-type": "text/html" } })],
    ["refused", refuses],
    ["refused", () => isCut("content_filter")],
    ["cut_off", () => isCut("max_output_tokens")],
    ["rate_limited", () => fails(429, QUESTION)],
    ["rate_limited", tooMany("rate_limit_exceeded")],
    ["no_money", tooMany("insufficient_quota")],
    ["no_money", tooMany("project_spend_limit_exceeded")],
    ["no_money", tooMany("api_key_spend_limit_exceeded")],
    ["no_money", tooMany("a_newer_code", "insufficient_quota")],
    ["server_error", () => fails(500, QUESTION)],
    ["server_error", () => fails(409, QUESTION)],
    ["unauthorized", () => fails(403, `Blocked: ${PERSON_CODE}`)],
    ["unauthorized", () => fails(401, `Incorrect API key provided: ${KEY}`)],
    ["bad_request", () => fails(400, QUESTION)],
    ["no_connection", () => Promise.reject(new TypeError(`fetch failed: ${QUESTION}`))],
    ["no_connection", breaks],
  ])("is only the code %s, and isn't tried again", async (code, reply) => {
    const output = [vi.spyOn(process.stdout, "write"), vi.spyOn(process.stderr, "write")];
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name));

    const { error, calls, requests } = await failureWith(reply);

    expect(requests).toHaveLength(1);
    expect(calls).toMatchObject([{ job: "answer", result: code }]);
    expect(error.message).toBe(code);
    expect(error.cause).toBeUndefined();
    const told = JSON.stringify([calls, error, error.stack]);
    for (const secret of [QUESTION, TEXT, KEY, PERSON_CODE, "Mira"]) expect(told).not.toContain(secret);
    for (const spy of [...output, ...logs]) expect(spy).not.toHaveBeenCalled();
  });

  it("still counts the tokens that OpenAI charges", async () => {
    const { calls } = await failureWith(() => isCut("max_output_tokens"));

    expect(calls).toMatchObject([{ tokens: { input: 100, output: 10 } }]);
    expect(calls[0]?.costUsd).toBeCloseTo((100 * 0.1 + 10 * 0.5) / 1_000_000, 12);
  });

  it.each([400, 401, 429, 500])("costs nothing when OpenAI answers with the error %i", async (status) => {
    const { calls } = await failureWith(() => fails(status, "No"));

    expect(calls).toMatchObject([{ tokens: { input: 0, output: 0 }, costUsd: 0 }]);
  });

  it.each(["ECONNREFUSED", "ENOTFOUND", "UND_ERR_CONNECT_TIMEOUT"])("costs nothing when nobody could connect: %s", async (code) => {
    const cause = Object.assign(new Error("no"), { code });
    const { calls } = await failureWith(() => Promise.reject(new TypeError("fetch failed", { cause })));

    expect(calls).toMatchObject([{ result: "no_connection", costUsd: 0 }]);
  });

  it.each([
    ["the connection is lost before the reply", () => Promise.reject(new TypeError("fetch failed"))],
    ["the connection is lost in the middle of the reply", breaks],
    ["the reply isn't JSON", () => new Response("<html>", { headers: { "content-type": "text/html" } })],
  ])("has a cost that isn't known when %s", async (_what, reply) => {
    const { calls } = await failureWith(reply);

    expect(calls).toMatchObject([{ tokens: null, costUsd: null }]);
    expect(calls[0]?.mostUsd).toBeGreaterThan(0.002);
  });

  it("stops when the caller does", async () => {
    const caller = new AbortController();
    setTimeout(() => caller.abort(), 10);

    const { error, calls } = await failureWith((_request, signal) => isSilent(signal), caller.signal);

    expect(error.message).toBe("aborted");
    expect(calls).toMatchObject([{ result: "aborted", tokens: null, costUsd: null }]);
  });

  it("stops when the caller does, also while the reply is arriving", async () => {
    const caller = new AbortController();
    setTimeout(() => caller.abort(), 10);

    const { error, calls } = await failureWith((_request, signal) => startsToSay(signal), caller.signal);

    expect(error.message).toBe("aborted");
    expect(calls).toMatchObject([{ result: "aborted", tokens: null, costUsd: null }]);
    expect(calls[0]?.mostUsd).toBeGreaterThan(0.002);
  });

  it("stops by itself before the game loses its patience", async () => {
    vi.useFakeTimers();
    const { rival, calls } = createFakeRival([(_request, signal) => isSilent(signal)]);

    const result = askRival(rival, "answer", contextFor(state));
    await vi.advanceTimersByTimeAsync(19_000);

    expect(await result).toMatchObject({ ok: false, cause: "rival_threw" });
    expect(calls).toMatchObject([{ result: "timeout", tokens: null, costUsd: null }]);
  });
});

describe("the reserve before a reply", () => {
  const named = { reply: { type: "answer", meaning: "yes", text: `${"\ud83d".repeat(290)}Mira!` } };
  const ended = play(state, ["rival", { type: "answer", text: "Yes" }], ["player", { type: "abandon" }]);

  it("has the most of each request, also of the one after a reply with the name", async () => {
    const reserved: (readonly number[])[] = [];
    const { rival, calls, requests } = createFakeRival([() => says(named)], {
      reserve(mostUsd) {
        expect(requests).toEqual([]);
        reserved.push(mostUsd);
        return Promise.resolve();
      },
    });

    await expect(rival.answer(contextFor(state))).rejects.toThrow("named_character");

    // Two requests, and one reserve before both.
    expect(calls).toHaveLength(2);
    expect(reserved).toHaveLength(1);
    const [first, second] = reserved[0]!;
    expect(calls[0]?.mostUsd).toBe(first);
    expect(calls[1]?.mostUsd).toBeLessThanOrEqual(second!);
    expect(second!).toBeLessThan(2 * first!);
  });

  it("is only one request when no name is forbidden", async () => {
    const reserve = vi.fn(() => Promise.resolve());
    const asked = play(startedWith("rival", { player: BRAM.id, rival: MIRA.id }), ["rival", { type: "ask", text: QUESTION }], [
      "player",
      { type: "answer", text: "Yes" },
    ]);
    const over = play(asked, ["player", { type: "abandon" }]);
    const { rival, calls } = createFakeRival([() => says({ reply: { type: "check", checks: [{ question: 1, doNotFit: [] }] } })], { reserve });

    await rival.findMismatches(contextFor(over));

    expect(reserve.mock.calls).toEqual([[[calls[0]?.mostUsd]]]);
  });

  it("isn't made without a request, such as when there is no answer to check", async () => {
    const reserve = vi.fn(() => Promise.resolve());
    const { rival, requests } = createFakeRival([() => says(good)], { reserve });

    expect(await rival.findMismatches(contextFor(ended))).toEqual([]);

    expect([reserve.mock.calls, requests]).toEqual([[], []]);
  });

  it("sends nothing if it fails, or if the caller stops meanwhile", async () => {
    const refused = createFakeRival([() => says(good)], { reserve: () => Promise.reject(new Error("No money")) });
    await expect(refused.rival.answer(contextFor(state))).rejects.toThrow("No money");

    const caller = new AbortController();
    const late = createFakeRival([() => says(good)], { reserve: () => Promise.resolve(caller.abort()) });
    await expect(late.rival.answer({ ...contextFor(state), signal: caller.signal })).rejects.toThrow("aborted");

    for (const { requests, calls } of [refused, late]) expect([requests, calls]).toEqual([[], []]);
  });
});

describe("whoever uses the rival", () => {
  it("knows the most that a call can cost before it, and can stop it", async () => {
    const named = { reply: { type: "answer", meaning: "yes", text: "Mira!" } };
    const allowed: number[] = [];
    const { rival, calls, requests } = createFakeRival([() => says(named)], {
      beforeCall(mostUsd) {
        if (allowed.length === 1) throw new Error("No money");
        allowed.push(mostUsd);
      },
    });

    await expect(rival.answer(contextFor(state))).rejects.toThrow("No money");

    // The second try, after a reply with the name, is another call.
    expect(requests).toHaveLength(1);
    expect(calls).toMatchObject([{ result: "named_character", mostUsd: allowed[0] }]);
  });
});
