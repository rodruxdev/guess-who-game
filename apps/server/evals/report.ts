import type { AiCall } from "../src/ai";
import type { StopReason } from "./budget";
import type { GameResult } from "./games";
import type { NotMeasured, QuestionResult } from "./questions";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 5 });
export const dollars = (amount: number) => usd.format(amount);
/** Such as "1 card" or "2 cards". */
export const count = (number: number, what: string) => `${number} ${what}${number === 1 ? "" : "s"}`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** OpenAI doesn't always say what it charged. Those calls count apart, with all that they can cost. */
export function costOfCalls(calls: readonly AiCall[]) {
  const unknown = calls.filter(({ costUsd }) => costUsd === null);
  return {
    costUsd: sum(calls.map(({ costUsd }) => costUsd ?? 0)),
    unknownCostCalls: unknown.length,
    unknownCostUpToUsd: sum(unknown.map(({ mostUsd }) => mostUsd)),
  };
}

export function describeCost(calls: readonly AiCall[]) {
  const { costUsd, unknownCostCalls, unknownCostUpToUsd } = costOfCalls(calls);
  if (unknownCostCalls === 0) return dollars(costUsd);
  const more = `up to ${dollars(unknownCostUpToUsd)} more in ${count(unknownCostCalls, "call")} without a known cost`;
  return `${dollars(costUsd)}, and ${more}`;
}

const timeOf = (calls: readonly AiCall[]) => sum(calls.map(({ ms }) => ms));

const countRight = (results: readonly QuestionResult[]) => results.filter(({ isRight }) => isRight).length;

/** Such as "es 40/50, pt 42/50". */
function rightBy(field: "language" | "type", results: readonly QuestionResult[]) {
  const names = new Set(results.map((result) => result[field]));
  const groups = [...names].map((name) => ({ name, group: results.filter((result) => result[field] === name) }));
  return groups.map(({ name, group }) => `${name} ${countRight(group)}/${group.length}`).join(", ");
}

function describeWrong({ id, character, question, expected, alsoAccepted = [], said, text, calls }: QuestionResult) {
  const wanted = [expected, ...alsoAccepted].join(" or ");
  const detail = said === "failed" ? calls.at(-1)?.result : `"${text}"`;
  return `    ${id} (${character}): "${question}" Expected ${wanted}, said ${said}: ${detail}`;
}

function describeCalls(calls: readonly AiCall[]) {
  const slowest = Math.max(...calls.map(({ ms }) => ms));
  const { costUsd, unknownCostCalls } = costOfCalls(calls);
  const known = calls.length - unknownCostCalls;
  const cost = known === 0 ? "without a known cost" : `${dollars(costUsd / known)} each`;
  const time = `${seconds(timeOf(calls) / calls.length)} on average and ${seconds(slowest)} the slowest`;
  return `  ${count(calls.length, "call")}, ${time}, ${cost}`;
}

export function describeQuestions(results: readonly QuestionResult[]) {
  const right = countRight(results);
  const named = results.filter(({ namedCharacter }) => namedCharacter).map(({ id }) => id);
  const wrong = results.filter(({ isRight }) => !isRight);
  return [
    `Questions: ${right} of ${results.length} right (${Math.round((right / results.length) * 100)}%)`,
    `  By language: ${rightBy("language", results)}`,
    `  By type: ${rightBy("type", results)}`,
    `  Named the character: ${named.length}${named.length > 0 ? ` (${named.join(", ")})` : ""}`,
    describeCalls(results.flatMap(({ calls }) => calls)),
    ...(wrong.length > 0 ? ["  Wrong:", ...wrong.map(describeWrong)] : []),
  ];
}

/** Such as "Not measured, because OpenAI failed: 1 (es-looks-01 timeout)". Nothing if there are none. */
export function describeNotMeasured(results: readonly NotMeasured[]) {
  if (results.length === 0) return [];
  const each = results.map(({ id, failure }) => `${id} ${failure}`).join(", ");
  return [`Not measured, because OpenAI failed: ${results.length} (${each})`];
}

function describeGame({ number, language, winner, reason, turns, loweredByMistake, failures, calls }: GameResult) {
  const ends = { ai: "the AI won in", person: "the person won in", draw: `a draw (${reason}) after` };
  const end = winner === null ? `it didn't end (${reason}) after` : ends[winner];
  const numbers = [
    `${end} ${count(turns, "turn")}`,
    `${count(loweredByMistake, "card")} lowered by mistake`,
    `${failures.length} failed replies`,
    count(calls.length, "call"),
    seconds(timeOf(calls)),
    describeCost(calls),
  ];
  return `  ${number} (${language}): ${numbers.join(", ")}`;
}

/** The run stopped the others, and that says nothing about how the AI plays. */
export const finished = (results: readonly GameResult[]) => results.filter(({ reason }) => reason !== "stopped");

export const describeGames = (results: readonly GameResult[]) => [
  `Games: the AI won ${results.filter(({ winner }) => winner === "ai").length} of ${finished(results).length}`,
  ...results.map(describeGame),
];

const WHY: Readonly<Record<Exclude<StopReason, "limit">, string>> = {
  interrupted: "because you pressed Ctrl+C",
  not_saved: "because it can't save the results",
  unauthorized: "because OpenAI doesn't accept the key, or the key can't use this model (unauthorized)",
  no_money: "because the project has no money left in OpenAI, or got to its own limit there (no_money)",
  bad_request: "because OpenAI doesn't accept what we send (bad_request)",
};

/** The end of "It stopped ...". */
export const whyStopped = (reason: StopReason, limitUsd: number) =>
  reason === "limit" ? `before the limit of ${dollars(limitUsd)}` : WHY[reason];

/** Such as "Failed calls: refused 2, timeout 1". Nothing if all of them went well. */
export function describeFailures(calls: readonly AiCall[]) {
  const codes = calls.map(({ result }) => result).filter((result) => result !== "ok");
  if (codes.length === 0) return [];
  const times = (code: string) => codes.filter((other) => other === code).length;
  return [`Failed calls: ${[...new Set(codes)].map((code) => `${code} ${times(code)}`).join(", ")}`];
}
