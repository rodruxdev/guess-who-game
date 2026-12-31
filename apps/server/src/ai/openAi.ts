import { findName } from "@whox-that/core/characters";
import type { Rival } from "@whox-that/core/rival";
import OpenAI, { APIConnectionTimeoutError, APIError } from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { Response, ResponseInput } from "openai/resources/responses/responses";
import { z } from "zod";
import { costOf, pricesOf, type Tokens } from "./prices";
import { PROMPT_VERSION, withoutName } from "./prompts";

/** Why a request gave nothing useful. It never has a text of OpenAI, which could repeat the request. */
export type AiFailure =
  | "named_character"
  /** The reply doesn't have the format we asked for. */
  | "malformed"
  | "refused"
  /** It needed more than MAX_OUTPUT_TOKENS. */
  | "cut_off"
  /** The caller stopped it, also because of its own time limit. */
  | "aborted"
  | "timeout"
  | "no_connection"
  /** Too many requests. It works again after a while. */
  | "rate_limited"
  /** The project can't pay, or it spent all that its own limit allows. */
  | "no_money"
  | "unauthorized"
  | "server_error"
  /** OpenAI doesn't accept what we sent. */
  | "bad_request";

/** One request to OpenAI. Only numbers and codes, so it can go to a log. */
export interface AiCall {
  readonly job: keyof Rival;
  readonly model: string;
  readonly promptVersion: string;
  readonly ms: number;
  /** Null when we don't know if OpenAI charged them, such as after a lost connection. */
  readonly tokens: Tokens | null;
  /** Null with the tokens. Whoever counts the money must take `mostUsd` then, and never 0. */
  readonly costUsd: number | null;
  /** The call can't cost more than this. */
  readonly mostUsd: number;
  readonly result: "ok" | AiFailure;
}

export interface ConnectionOptions {
  readonly apiKey: string;
  /** Where OpenAI is. Without it, the library decides. */
  readonly baseURL?: string;
  readonly model: string;
  /** Tells OpenAI who plays, without saying who they are: personCode.ts. It must never be in a log or in a message. */
  readonly personCode: string;
  /** Before each request, with its `mostUsd`. If it throws, the request isn't sent. */
  readonly beforeCall?: (mostUsd: number) => void;
  /** Before the requests of one reply, with the most that each one can cost. If it fails, nothing is sent. */
  readonly reserve?: (mostUsd: readonly number[]) => Promise<void>;
  readonly onCall: (call: AiCall) => void;
  readonly fetch?: typeof fetch;
}

interface Reply {
  readonly type: string;
  readonly text?: string;
}

interface Question<T extends Reply> {
  readonly job: keyof Rival;
  readonly prompt: string;
  /** What changes in each request. The texts of the person only go here. */
  readonly game: object;
  readonly schema: z.ZodType<{ reply: T }>;
  /** Names that the text of the reply can't have. */
  readonly forbidden: readonly string[];
  readonly signal: AbortSignal;
}

type Outcome<T> =
  | { readonly result: "ok"; readonly reply: T }
  | { readonly result: "named_character"; readonly said: string; readonly name: string }
  | { readonly result: Exclude<AiFailure, "named_character"> };

/** For the reply and what the model thinks before it. */
export const MAX_OUTPUT_TOKENS = 4_000;
/** Less than the limit of `askRival`, to tell a slow OpenAI from a caller that stops. */
const TIMEOUT_MS = 18_000;

const NO_TOKENS: Tokens = { input: 0, cached: 0, cacheWrites: 0, output: 0 };

const count = z.number().int().nonnegative();
const usageSchema = z.object({
  input_tokens: count,
  input_tokens_details: z.object({ cached_tokens: count.nullish(), cache_write_tokens: count.nullish() }).nullish(),
  output_tokens: count,
});

/** What OpenAI doesn't tell counts as the most expensive. Null if the numbers are missing or don't add up. */
function tokensOf(usage: unknown): Tokens | null {
  const { data } = usageSchema.safeParse(usage);
  if (!data) return null;
  const input = data.input_tokens;
  const cached = data.input_tokens_details?.cached_tokens ?? 0;
  const cacheWrites = data.input_tokens_details?.cache_write_tokens ?? Math.max(0, input - cached);
  return cached + cacheWrites > input ? null : { input, cached, cacheWrites, output: data.output_tokens };
}

const statusOf = (error: unknown) => (error instanceof APIError ? (error.status as number | undefined) : undefined);

/** The codes of Node for a connection that was never open. */
const NEVER_OPEN = ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"];

/** The library and `fetch` put the first error inside others. */
function wasNeverOpen(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return NEVER_OPEN.includes((error as { code?: string }).code ?? "") || wasNeverOpen(error.cause);
}

/** For sure: OpenAI answered with an error, or it never received the request. */
const isFree = (error: unknown) => statusOf(error) !== undefined || wasNeverOpen(error);

/**
 * The codes of OpenAI for a project without money. They come with a 429, like too many requests:
 * https://developers.openai.com/api/docs/guides/error-codes
 */
const NO_MONEY = new Set<unknown>([
  // The general one. When there is a more exact code, this one is the type.
  "insufficient_quota",
  "api_key_spend_limit_exceeded",
  "billing_not_active",
  "credit_balance_exhausted",
  "usage_limit_exceeded",
  "project_spend_limit_exceeded",
  "organization_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
]);

/** The code of an error of the library, without anything of its text. The signal is the one of who asked. */
export function failureOf(error: unknown, signal?: AbortSignal) {
  if (error instanceof APIConnectionTimeoutError) return "timeout";
  const status = statusOf(error);
  if (status === undefined) {
    // Before the others, because the caller can stop while the reply is still arriving.
    if (signal?.aborted) return "aborted";
    // When the connection is lost in the middle of the reply, the error of `fetch` has a cause. When the
    // library can't read a complete reply, its error has none.
    const isRead = error instanceof Error && !(error instanceof APIError) && error.cause === undefined;
    return isRead ? "malformed" : "no_connection";
  }
  if (error instanceof APIError && (NO_MONEY.has(error.code) || NO_MONEY.has(error.type))) return "no_money";
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "unauthorized";
  // 408 and 409 aren't about what we sent: OpenAI took too long, or was busy with something else.
  return status >= 500 || status === 408 || status === 409 ? "server_error" : "bad_request";
}

/** Fails if the reply doesn't have the format we asked for. */
function read<T extends Reply>(response: Response, { schema, forbidden }: Question<T>): Outcome<T> {
  const { status, incomplete_details, output, output_text } = response;
  if (incomplete_details?.reason === "max_output_tokens") return { result: "cut_off" };
  const isRefusal = output.some(
    (item) => item.type === "message" && item.content.some(({ type }) => type === "refusal"),
  );
  if (isRefusal || incomplete_details) return { result: "refused" };
  if (status !== "completed") return { result: "server_error" };
  const { reply } = schema.parse(JSON.parse(output_text));
  const name = findName(reply.text ?? "", forbidden);
  // Written again, because the model could add spaces without end, and this goes back to it.
  return name === undefined ? { result: "ok", reply } : { result: "named_character", said: JSON.stringify({ reply }), name };
}

function readOrFail<T extends Reply>(response: Response, question: Question<T>): Outcome<T> {
  try {
    return read(response, question);
  } catch {
    return { result: "malformed" };
  }
}

/** What OpenAI receives for a question. */
const requestFor = (model: string, personCode: string, { schema }: Question<Reply>, input: ResponseInput) =>
  ({
    model,
    input,
    text: { format: zodTextFormat(schema, "reply") },
    // The least that still thinks. The default would be "medium".
    reasoning: { effort: "low" },
    max_output_tokens: MAX_OUTPUT_TOKENS,
    store: false,
    safety_identifier: personCode,
  }) as const;

/** The same question once more, after a reply with a name. */
const again = (input: ResponseInput, said: string, name: string): ResponseInput => [
  ...input,
  { role: "assistant", content: said },
  { role: "developer", content: withoutName(name) },
];

/** All that the rival asks goes through here. */
export function connect({ apiKey, baseURL, model, personCode, beforeCall, reserve, onCall, fetch }: ConnectionOptions) {
  const prices = pricesOf(model);
  // Its logs can have the texts of the game, and whoever uses the rival decides when to try again.
  const client = new OpenAI({ apiKey, baseURL, fetch, logLevel: "off", maxRetries: 0, timeout: TIMEOUT_MS });

  /** A token has at least one byte, so the request can't have more tokens than bytes. */
  function mostCostOf(request: object, moreTokens = 0) {
    const input = Buffer.byteLength(JSON.stringify(request)) + moreTokens;
    return costOf(prices, { input, cached: 0, cacheWrites: input, output: MAX_OUTPUT_TOKENS });
  }

  /** The most that each request of a question can cost. The second one repeats what the model said in the first one. */
  function mostCostsOf(question: Question<Reply>, input: ResponseInput): readonly number[] {
    const first = mostCostOf(requestFor(model, personCode, question, input));
    if (question.forbidden.length === 0) return [first];
    const longest = question.forbidden.reduce((one, other) => (Buffer.byteLength(other) > Buffer.byteLength(one) ? other : one));
    return [first, mostCostOf(requestFor(model, personCode, question, again(input, "", longest)), MAX_OUTPUT_TOKENS)];
  }

  async function send<T extends Reply>(question: Question<T>, input: ResponseInput) {
    const request = requestFor(model, personCode, question, input);
    const mostUsd = mostCostOf(request);
    beforeCall?.(mostUsd);

    const start = performance.now();
    const { tokens, outcome } = await client.responses.create(request, { signal: question.signal }).then(
      (response) => ({ tokens: tokensOf(response?.usage), outcome: readOrFail(response, question) }),
      (error: unknown) => ({
        tokens: isFree(error) ? NO_TOKENS : null,
        outcome: { result: failureOf(error, question.signal) } as const,
      }),
    );
    onCall({
      job: question.job,
      model,
      promptVersion: PROMPT_VERSION,
      ms: Math.round(performance.now() - start),
      tokens,
      costUsd: tokens && costOf(prices, tokens),
      mostUsd,
      result: outcome.result,
    });
    return outcome;
  }

  /** Fails with the code of the failure and nothing else. */
  return async function ask<T extends Reply>(question: Question<T>): Promise<T> {
    // From what changes least to what changes most: OpenAI charges less for a beginning that it has seen before.
    const input: ResponseInput = [
      { role: "developer", content: question.prompt },
      { role: "user", content: JSON.stringify(question.game) },
    ];
    if (reserve) {
      await reserve(mostCostsOf(question, input));
      // The caller could stop meanwhile.
      if (question.signal.aborted) throw new Error("aborted");
    }
    let outcome = await send(question, input);
    if (outcome.result === "named_character") {
      outcome = await send(question, again(input, outcome.said, outcome.name));
    }
    if (outcome.result !== "ok") throw new Error(outcome.result);
    return outcome.reply;
  };
}
