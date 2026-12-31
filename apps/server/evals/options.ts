import { parseArgs } from "node:util";
import { LANGUAGES } from "@whox-that/core/shared";
import { z } from "zod";
import { QUESTION_TYPES } from "./questions";

const oneOf = <const T extends readonly string[]>(values: T) =>
  z.enum(values, `must be one of these: ${values.join(", ")}`);

const number = (isValid: (value: number) => boolean, message: string) =>
  z.string().transform(Number).refine(isValid, message);

const optionsSchema = z.object({
  level: oneOf(["names", "facts"]).default("names"),
  only: oneOf(["questions", "games"]).optional(),
  language: oneOf(LANGUAGES).optional(),
  type: oneOf(QUESTION_TYPES).optional(),
  games: number((value) => Number.isInteger(value) && value >= 1, "must be a whole number from 1").default(6),
  "limit-usd": number(
    (value) => value > 0 && Number.isFinite(value),
    "must be a number of dollars, such as 0.50",
  ).default(0.5),
});

export type Options = z.infer<typeof optionsSchema>;

const string = { type: "string" } as const;

/** Fails with one line that says which option is wrong, or which two can't go together. */
export function readOptions(args: string[]): Options {
  const names = Object.keys(optionsSchema.shape);
  const { values } = parseArgs({ args, options: Object.fromEntries(names.map((name) => [name, string])) });
  const result = optionsSchema.safeParse(values);
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) => `--${path.join()} ${message}.`).join(" "));
  }
  const { only } = result.data;
  // With `values`, because `result` also has the options that nobody wrote.
  if (only === "games" && values.type !== undefined) throw new Error("--type can't go with --only games.");
  if (only === "questions" && values.games !== undefined) throw new Error("--games can't go with --only questions.");
  return result.data;
}
