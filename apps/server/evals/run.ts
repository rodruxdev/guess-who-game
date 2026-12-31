import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { LANGUAGES } from "@whox-that/core/shared";
import { DEFAULT_MODEL, type Level, PROMPT_VERSION } from "../src/ai";
import { type Budget, createBudget, type StopReason } from "./budget";
import { type GameResult, playGame } from "./games";
import { readOptions } from "./options";
import { askQuestion, isMeasured, loadQuestions, type NotMeasured, type QuestionResult } from "./questions";
import {
  costOfCalls,
  count,
  describeCost,
  describeFailures,
  describeGames,
  describeNotMeasured,
  describeQuestions,
  dollars,
  finished,
  whyStopped,
} from "./report";
import { openSeat } from "./seat";

interface EvalsOptions {
  readonly args: string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Has questions.json, and receives the results. */
  readonly folder: string;
  readonly print: (line: string) => void;
  /** Receives what to do when the person presses Ctrl+C. */
  readonly onInterrupt?: (stop: () => void) => void;
  /** For tests. */
  readonly fetch?: typeof fetch;
  /** The pause before trying again. For tests. */
  readonly wait?: (ms: number) => Promise<unknown>;
}

const AT_ONCE = 5;
/** What the running calls have to end after Ctrl+C. */
const MOMENT_MS = 5_000;

/**
 * Dollars of a normal question and a normal game, only for the estimate. They come from 30 games of
 * the fake AI of the tests, with 300 tokens of thinking in each call and games twice as long.
 * Replace them with the numbers of the first real run.
 */
const TYPICAL_USD: Record<Level, { question: number; game: number }> = {
  names: { question: 0.0003, game: 0.009 },
  facts: { question: 0.0003, game: 0.012 },
};

/** Runs a few at a time, until something stops the run. */
async function runAll<T>(items: readonly T[], budget: Budget, run: (item: T, index: number) => Promise<void>) {
  const queue = items.entries();
  const worker = async () => {
    for (const [index, item] of queue) {
      if (budget.stopped !== null) return;
      await run(item, index);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

/** Through a draft, so `file` is always complete. Without promises, so two saves never mix. */
function write(file: string, results: object) {
  mkdirSync(dirname(file), { recursive: true });
  const draft = `${file}.tmp`;
  writeFileSync(draft, `${JSON.stringify(results, null, 2)}\n`);
  renameSync(draft, file);
}

/** For the end of the process. The limit is a normal end, and 130 is the usual one after Ctrl+C. */
function codeFor(stopped: StopReason | null) {
  if (stopped === null || stopped === "limit") return 0;
  return stopped === "interrupted" ? 130 : 1;
}

/** Returns the code for the end of the process. Fails with one line when it can't start. */
async function run({ args, env, folder, print, onInterrupt, fetch, wait = pause }: EvalsOptions): Promise<number> {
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

  const date = new Date().toISOString();
  const file = join(folder, "results", `${date.slice(0, 19).replaceAll(":", "-")}-${level}.json`);
  const budget = createBudget(limitUsd);
  const answered = questions.map((): QuestionResult | NotMeasured | null => null);
  const played = table.map((): GameResult | null => null);

  const soFar = () => {
    const results = answered.filter((result) => result !== null);
    return {
      questions: results.filter(isMeasured),
      notMeasured: results.flatMap((result) => (isMeasured(result) ? [] : [result])),
      games: played.filter((game) => game !== null),
    };
  };

  /** Writes all that there is so far. Without it, going on would lose what we pay, so a failure stops the run. */
  function save(isFinished = false): boolean {
    try {
      write(file, {
        ...{ date, model: DEFAULT_MODEL, level, promptVersion: PROMPT_VERSION, options },
        ...{ finished: isFinished, stoppedBy: budget.stopped },
        ...costOfCalls(budget.calls),
        ...soFar(),
      });
      return true;
    } catch {
      budget.stop("not_saved");
      return false;
    }
  }

  if (!save()) throw new Error(`It can't save the results in ${dirname(file)}.`);

  const typical = TYPICAL_USD[level];
  const estimate = questions.length * typical.question + table.length * typical.game;
  print(`Model ${DEFAULT_MODEL}, level ${level}, prompt version ${PROMPT_VERSION}.`);
  print(
    `${count(questions.length, "question")} and ${count(table.length, "game")}, about ${dollars(estimate)}. ` +
      `It stops before ${dollars(limitUsd)}.`,
  );

  const patience = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  onInterrupt?.(() => {
    budget.stop("interrupted");
    save();
    print("Stopping. The calls that are running have a moment to end. Press Ctrl+C again to end now.");
    timer = setTimeout(() => patience.abort(), MOMENT_MS);
  });

  const newSeat = () => openSeat({ apiKey, series, level, personCode: "evals", fetch }, budget, patience.signal);
  await runAll(questions, budget, async (question, index) => {
    answered[index] = await askQuestion(question, newSeat(), wait);
    save();
  });
  await runAll(table, budget, async (game, index) => {
    played[index] = await playGame(game, newSeat());
    save();
  });
  await budget.allEnded();
  clearTimeout(timer);

  const isSaved = save(budget.stopped === null);
  const { stopped } = budget;
  const results = soFar();
  const summary = [
    ...(results.questions.length > 0 ? describeQuestions(results.questions) : []),
    ...describeNotMeasured(results.notMeasured),
    ...(results.games.length > 0 ? describeGames(results.games) : []),
    ...describeFailures(budget.calls),
    `Cost: ${describeCost(budget.calls)}`,
  ];
  for (const line of summary) print(line);
  if (stopped !== null) {
    const tried = results.questions.length + results.notMeasured.length;
    const missingQuestions = count(questions.length - tried, "question");
    const missingGames = count(table.length - finished(results.games).length, "game");
    print(`It stopped ${whyStopped(stopped, limitUsd)}. Missing: ${missingQuestions} and ${missingGames}.`);
  }
  if (isSaved) print(`Everything is in ${file}`);
  return codeFor(stopped);
}

/** Returns the code for the end of the process. */
export async function runEvals(options: EvalsOptions): Promise<number> {
  try {
    return await run(options);
  } catch (error) {
    options.print((error as Error).message);
    return 1;
  }
}
