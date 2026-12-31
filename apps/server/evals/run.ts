import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { LANGUAGES } from "@whox-that/core/shared";
import { DEFAULT_MODEL, type Level, PROMPT_VERSION } from "../src/ai";
import { type Budget, createBudget } from "./budget";
import { playGame } from "./games";
import { readOptions } from "./options";
import { askQuestion, loadQuestions } from "./questions";
import {
  costOfCalls,
  count,
  describeCost,
  describeFailures,
  describeGames,
  describeQuestions,
  dollars,
  finished,
} from "./report";
import { openSeat } from "./seat";

interface EvalsOptions {
  readonly args: string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Has questions.json, and receives the results. */
  readonly folder: string;
  readonly print: (line: string) => void;
  /** For tests. */
  readonly fetch?: typeof fetch;
}

const AT_ONCE = 5;

/**
 * Dollars of a normal question and a normal game, only for the estimate. They come from 30 games of
 * the fake AI of the tests, with 300 tokens of thinking in each call and games twice as long.
 * Replace them with the numbers of the first real run.
 */
const TYPICAL_USD: Record<Level, { question: number; game: number }> = {
  names: { question: 0.0003, game: 0.009 },
  facts: { question: 0.0003, game: 0.012 },
};

/** Runs a few at a time, until the limit. Returns the ones that finished, in order. */
async function runAll<T, R>(items: readonly T[], budget: Budget, run: (item: T) => Promise<R | null>): Promise<R[]> {
  const results = items.map((): R | null => null);
  const queue = items.entries();
  const worker = async () => {
    for (const [index, item] of queue) {
      if (budget.isOver) return;
      results[index] = await run(item);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return results.filter((result) => result !== null);
}

/** Fails with one line when it can't start. */
async function run({ args, env, folder, print, fetch }: EvalsOptions) {
  if (env.CI) throw new Error("The evals cost money, so they don't run in CI.");
  const options = readOptions(args);
  const { level, only, language, type, games, "limit-usd": limitUsd } = options;
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("There is no OPENAI_API_KEY. Put it in the file .env, at the root of the repository.");
  const { name: series, characters: pool } = await createAvatarAdapter().loadSet();
  const all = only === "games" ? [] : await loadQuestions(join(folder, "questions.json"), pool);
  const questions = all.filter(
    ({ question }) => (!language || question.language === language) && (!type || question.type === type),
  );
  const languages = language ? [language] : LANGUAGES;
  const table = Array.from({ length: only === "questions" ? 0 : games }, (_, i) => ({
    number: i + 1,
    language: languages[i % languages.length]!,
    pool,
  }));

  const typical = TYPICAL_USD[level];
  const estimate = questions.length * typical.question + table.length * typical.game;
  print(`Model ${DEFAULT_MODEL}, level ${level}, prompt version ${PROMPT_VERSION}.`);
  print(
    `${count(questions.length, "question")} and ${count(table.length, "game")}, about ${dollars(estimate)}. ` +
      `It stops before ${dollars(limitUsd)}.`,
  );

  const budget = createBudget(limitUsd);
  const newSeat = () => openSeat({ apiKey, series, level, personCode: "evals", fetch }, budget);
  const answered = await runAll(questions, budget, (question) => askQuestion(question, newSeat()));
  const played = await runAll(table, budget, (game) => playGame(game, newSeat()));
  await budget.allEnded();

  const summary = [
    ...(answered.length > 0 ? describeQuestions(answered) : []),
    ...(played.length > 0 ? describeGames(played) : []),
    ...describeFailures(budget.calls),
    `Cost: ${describeCost(budget.calls)}`,
  ];
  for (const line of summary) print(line);
  if (budget.isOver) {
    const missingQuestions = count(questions.length - answered.length, "question");
    const missingGames = count(table.length - finished(played).length, "game");
    print(`It stopped before the limit of ${dollars(limitUsd)}. Missing: ${missingQuestions} and ${missingGames}.`);
  }

  const date = new Date().toISOString();
  const file = join(folder, "results", `${date.slice(0, 19).replaceAll(":", "-")}-${level}.json`);
  const results = {
    ...{ date, model: DEFAULT_MODEL, level, promptVersion: PROMPT_VERSION, options },
    ...costOfCalls(budget.calls),
    ...{ stoppedAtLimit: budget.isOver, questions: answered, games: played },
  };
  await mkdir(join(folder, "results"), { recursive: true });
  await writeFile(file, `${JSON.stringify(results, null, 2)}\n`);
  print(`Everything is in ${file}`);
}

/** Returns the code for the end of the process. */
export async function runEvals(options: EvalsOptions): Promise<number> {
  try {
    await run(options);
    return 0;
  } catch (error) {
    options.print((error as Error).message);
    return 1;
  }
}
