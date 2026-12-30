import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createArchive } from "../src/data";
import { createAnswerReporter, createReporter } from "../src/records";
import { runReports } from "./run";

const TABLES = join(import.meta.dirname, "../migrations");
const KEY = Buffer.alloc(32, "k");

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "whox-that-reports-"));
});
afterEach(() => rm(folder, { recursive: true }));

const databaseUrl = () => pathToFileURL(join(folder, "test.db")).href;

async function run(env: Record<string, string>) {
  const lines: string[] = [];
  const code = await runReports({ env, print: (line) => lines.push(line) });
  return { code, lines };
}

/** Ana reports what Ben wrote. */
const report = (key: Buffer, gameId: string, at: number, name: string | null, texts: readonly string[]) =>
  createReporter(key)({
    gameId,
    by: "player",
    reason: name === null ? null : "offensive",
    language: "es",
    name,
    messages: texts.map((text, index) => ({ id: String(index), role: "rival", text, status: "sent" })),
    at,
  });

it("shows the newest report first, also when one of them can't be decrypted", async () => {
  const archive = createArchive({ url: databaseUrl(), tables: TABLES });
  const day = (date: number) => Date.UTC(2026, 11, date, 9, 5);
  for (const entry of [
    report(KEY, "one", day(1), "Ben", ["Hello", "Bye"]),
    report(Buffer.alloc(32, "x"), "two", day(2), "Ben", ["Hidden"]),
    report(KEY, "three", day(3), null, []),
  ]) {
    await archive.keep(entry);
  }
  await archive.close();

  const { code, lines } = await run({
    DATABASE_URL: `${databaseUrl()}?authToken=SECRET`,
    REPORTS_KEY: KEY.toString("base64"),
  });

  expect(lines).toEqual([
    `Database: ${databaseUrl()}`,
    "Reports: 3",
    "",
    "2026-12-03 09:05 UTC, reason: none, language: es",
    "  Nickname: none",
    "  They wrote nothing.",
    "",
    "2026-12-02 09:05 UTC, reason: offensive, language: es",
    "  It can't be decrypted. It was written with another REPORTS_KEY, or changed later.",
    "",
    "2026-12-01 09:05 UTC, reason: offensive, language: es",
    "  Nickname: Ben",
    "  > Hello",
    "  > Bye",
  ]);
  expect(code).toBe(0);
});

it("shows an answer of the AI with its question and the character", async () => {
  const archive = createArchive({ url: databaseUrl(), tables: TABLES });
  const answer = createAnswerReporter(KEY)({
    gameId: "one",
    messageId: "m3",
    reason: "wrong_answer",
    language: "en",
    character: "Mira Vale",
    question: "Bald?\u0007",
    answer: "Yes\nVery",
    at: Date.UTC(2026, 11, 1, 9, 5),
  });
  await archive.keep(answer);
  await archive.close();

  const { lines } = await run({ DATABASE_URL: databaseUrl(), REPORTS_KEY: KEY.toString("base64") });

  expect(lines.slice(3)).toEqual([
    "2026-12-01 09:05 UTC, reason: wrong_answer, language: en",
    "  Character: Mira Vale",
    "  Question: Bald?\ufffd",
    "  Answer: Yes\ufffdVery",
  ]);
});

it("replaces what could change the terminal, and nothing else", async () => {
  const archive = createArchive({ url: databaseUrl(), tables: TABLES });
  await archive.keep(report(KEY, "one", 0, "B\u001b[31men", ["a\r\nb\u202ec\u0007", "¿Qué? 👩‍🚀"]));
  await archive.close();

  const { lines } = await run({ DATABASE_URL: databaseUrl(), REPORTS_KEY: KEY.toString("base64") });

  expect(lines.slice(-3)).toEqual(["  Nickname: B\ufffd[31men", "  > a\ufffd\ufffdb\ufffdc\ufffd", "  > ¿Qué? 👩‍🚀"]);
});

it("doesn't create the tables of a database that no server has used", async () => {
  const env = { DATABASE_URL: databaseUrl(), REPORTS_KEY: KEY.toString("base64") };

  for (const time of ["first", "second"]) {
    const { code, lines } = await run(env);
    expect(code, time).toBe(1);
    expect(lines.at(-1)).toContain("no such table");
  }
});

it("says which variables are missing", async () => {
  const { code, lines } = await run({});

  expect(code).toBe(1);
  expect(lines.join("\n")).toMatch(/^DATABASE_URL .*\nREPORTS_KEY /);
});
