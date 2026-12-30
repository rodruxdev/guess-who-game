import { createOpenAiRival, type AiCall, type OpenAiRivalOptions } from "./index";

/** What OpenAI would receive. */
export interface SentRequest {
  readonly model: string;
  readonly store: boolean;
  readonly max_output_tokens: number;
  readonly input: readonly { readonly role: string; readonly content: string }[];
  readonly text: { readonly format: { readonly type: string; readonly strict: boolean; readonly schema: object } };
}

/** `cached` and `written` are part of `input`, as in the real one. */
interface Usage {
  readonly input: number;
  readonly cached?: number;
  readonly written?: number;
  readonly output: number;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const respond = (status: string, content: readonly object[], more: object) =>
  json(200, {
    id: "resp_1",
    object: "response",
    status,
    output: [{ type: "message", id: "msg_1", role: "assistant", status, content }],
    ...more,
  });

const usageOf = ({ input, cached = 0, written = 0, output }: Usage) => ({
  input_tokens: input,
  input_tokens_details: { cached_tokens: cached, cache_write_tokens: written },
  output_tokens: output,
  output_tokens_details: { reasoning_tokens: 0 },
  total_tokens: input + output,
});

const usage = usageOf({ input: 100, output: 10 });
const textOf = (text: string) => [{ type: "output_text", text, annotations: [] }];

/** The replies that the real OpenAI can give. */
export const says = (value: unknown, tokens?: Usage) =>
  respond("completed", textOf(JSON.stringify(value)), { usage: tokens ? usageOf(tokens) : usage });
/** With the tokens as they come, also when something is wrong or missing. */
export const saysWithUsage = (value: unknown, usage?: unknown) =>
  respond("completed", textOf(JSON.stringify(value)), { usage });
export const refuses = () => respond("completed", [{ type: "refusal", refusal: "I can't help." }], { usage });
export const isCut = (reason: "max_output_tokens" | "content_filter") =>
  respond("incomplete", textOf('{"reply":{"ty'), { usage, incomplete_details: { reason } });
/** The connection is lost in the middle of the reply. The real `fetch` fails with the same error. */
export const breaks = () =>
  new Response(
    new ReadableStream({
      start(body) {
        body.enqueue(new TextEncoder().encode('{"id":"resp_1","output":['));
        body.error(new TypeError("terminated", { cause: new Error("other side closed") }));
      },
    }),
    { headers: { "content-type": "application/json" } },
  );
/** The answer starts and never ends. */
export const neverEnds = () =>
  new Response(new ReadableStream({ start: (body) => body.enqueue(new TextEncoder().encode('{"results":[')) }), {
    headers: { "content-type": "application/json" },
  });
/** The answer of the moderation, with a part of what it says about each category. */
export const moderates = (flagged: boolean) =>
  json(200, {
    id: "modr-1",
    model: "omni-moderation-latest",
    results: [{ flagged, categories: { harassment: flagged }, category_scores: { harassment: 0.5 } }],
  });
export const fails = (status: number, message: string) =>
  json(status, { error: { message, type: "error", code: null } });
/** Never answers. Like the real `fetch`, it stops when the caller does. */
export const isSilent = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });

type Reply = (request: SentRequest, signal: AbortSignal) => Response | Promise<Response>;

export const KEY = "sk-not-a-real-key";

/** A fake OpenAI that gives these replies in order, or always the only one. */
export function fakeOpenAi(...replies: readonly [Reply, ...Reply[]]) {
  const requests: SentRequest[] = [];
  const fakeFetch: typeof fetch = async (_url, init) => {
    const request = JSON.parse(init?.body as string) as SentRequest;
    requests.push(request);
    const reply = replies.length === 1 ? replies[0] : replies[requests.length - 1];
    if (!reply) throw new Error("The fake has no more replies");
    return reply(request, init?.signal as AbortSignal);
  };
  return { fetch: fakeFetch, requests };
}

/** A rival that uses the fake, with all that OpenAI received and all the numbers. */
export function createFakeRival(replies: readonly [Reply, ...Reply[]], options: Partial<OpenAiRivalOptions> = {}) {
  const { fetch, requests } = fakeOpenAi(...replies);
  const calls: AiCall[] = [];
  const rival = createOpenAiRival({
    apiKey: KEY,
    series: "The Vale",
    onCall: (call) => calls.push(call),
    fetch,
    ...options,
  });
  return { rival, requests, calls };
}

/** The instructions of a request. */
export const promptOf = (request?: SentRequest) => request?.input[0]?.content ?? "";
/** The game of a request, with the texts of the person. */
export const dataOf = (request?: SentRequest) => JSON.parse(request?.input[1]?.content ?? "") as unknown;
