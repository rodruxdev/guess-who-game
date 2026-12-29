export interface Tokens {
  /** All that was sent. `cached` and `cacheWrites` are part of it. */
  readonly input: number;
  readonly cached: number;
  readonly cacheWrites: number;
  readonly output: number;
}

/**
 * Dollars for each million tokens. Checked on 2026-12-29:
 * https://developers.openai.com/api/docs/pricing
 */
const PRICES = new Map<string, Tokens>([
  ["gpt-6-luna", { input: 0.1, cached: 0.01, cacheWrites: 0.125, output: 0.5 }],
]);

export function pricesOf(model: string): Tokens {
  const prices = PRICES.get(model);
  if (!prices) throw new Error(`The model ${model} has no price in prices.ts`);
  return prices;
}

export function costOf(prices: Tokens, { input, cached, cacheWrites, output }: Tokens) {
  const plain = input - cached - cacheWrites;
  const total =
    plain * prices.input + cached * prices.cached + cacheWrites * prices.cacheWrites + output * prices.output;
  return total / 1_000_000;
}
