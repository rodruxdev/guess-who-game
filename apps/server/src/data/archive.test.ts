import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FinishedGame, Report } from "../records";
import { createArchive } from "./index";

const TABLES = join(import.meta.dirname, "../../migrations");

const GAME: FinishedGame = {
  type: "game",
  id: "game-1",
  endedAt: Date.UTC(2026, 11, 29),
  rival: "friend",
  callMode: true,
  language: "pt",
  winner: null,
  reason: "reported",
  turns: 7,
};
const AI = {
  model: "gpt-6-luna",
  promptVersion: "2",
  calls: 40,
  failures: 3,
  inputTokens: 300_000,
  outputTokens: 20_000,
  cost: 41_500,
  simpleTookOver: true,
};
const WITHOUT_AI = {
  ai_model: null,
  ai_prompt_version: null,
  ai_calls: null,
  ai_failures: null,
  ai_input_tokens: null,
  ai_output_tokens: null,
  ai_cost: null,
  ai_simple_took_over: null,
};
const REPORT: Report = {
  type: "report",
  id: "game-1/player",
  reportedAt: Date.UTC(2026, 11, 29),
  reason: "offensive",
  language: "pt",
  text: "encrypted",
};

let folder: string;
const opened: ReturnType<typeof createArchive>[] = [];
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "whox-that-archive-"));
});
afterEach(async () => {
  for (const { close } of opened.splice(0)) await close();
  await rm(folder, { recursive: true });
});

const urlOf = (...path: string[]) => pathToFileURL(join(folder, ...path)).href;

function openArchive(url = urlOf("test.db")) {
  const archive = createArchive({ url, tables: TABLES });
  opened.push(archive);
  return archive;
}

/** Looks at the file without the archive. */
async function rowsOf(table: string) {
  const client = createClient({ url: urlOf("test.db") });
  const { rows } = await client.execute(`SELECT * FROM ${table}`);
  client.close();
  return rows.map((row) => ({ ...row }));
}

describe("the archive", () => {
  it("keeps each entry once, with all that it has", async () => {
    const archive = openArchive();
    for (const entry of [GAME, REPORT]) await archive.keep(entry);

    // As when two servers keep the same one.
    await archive.keep({ ...GAME, turns: 99 });
    await openArchive().keep({ ...REPORT, text: "other" });

    expect(await rowsOf("finished_games")).toEqual([
      {
        id: "game-1",
        ended_at: GAME.endedAt,
        rival: "friend",
        call_mode: 1,
        language: "pt",
        winner: null,
        reason: "reported",
        turns: 7,
        ...WITHOUT_AI,
      },
    ]);
    expect(await archive.reports()).toEqual([REPORT]);
  });

  it("keeps the numbers of the AI in their own columns", async () => {
    const archive = openArchive();

    await archive.keep({ ...GAME, rival: "ai", ai: AI });

    expect(await rowsOf("finished_games")).toMatchObject([
      {
        rival: "ai",
        ai_model: "gpt-6-luna",
        ai_prompt_version: "2",
        ai_calls: 40,
        ai_failures: 3,
        ai_input_tokens: 300_000,
        ai_output_tokens: 20_000,
        ai_cost: 41_500,
        ai_simple_took_over: 1,
      },
    ]);
  });

  it("forgets only the reports from before a moment, and gives the newest one first", async () => {
    const archive = openArchive();
    const reports = [1_000, 3_000, 2_000].map((reportedAt) => ({ ...REPORT, id: `at ${reportedAt}`, reportedAt }));
    for (const entry of [{ ...GAME, endedAt: 1_000 }, ...reports]) await archive.keep(entry);

    await archive.forgetReports(2_000);

    expect((await archive.reports()).map(({ id }) => id)).toEqual(["at 3000", "at 2000"]);
    expect(await rowsOf("finished_games")).toHaveLength(1);
  });

  it("creates the tables once when two servers start at the same moment", async () => {
    const archives = [openArchive(), openArchive()];

    await Promise.all(archives.map((archive, index) => archive.keep({ ...GAME, id: `game-${index}` })));

    expect(await rowsOf("finished_games")).toHaveLength(2);
    expect(await rowsOf("__drizzle_migrations")).toHaveLength(2);
  });

  it("doesn't fail before the first query, and tries again with the next one", async () => {
    const archive = openArchive(urlOf("missing", "test.db"));
    await expect(archive.keep(REPORT)).rejects.toThrow();

    await mkdir(join(folder, "missing"));

    await archive.keep(REPORT);
    expect(await archive.reports()).toEqual([REPORT]);
  });

  it("fails with a code, and without the values of the entry", async () => {
    const archive = openArchive();
    const wrong = { ...REPORT, language: null } as unknown as Report;

    const error: unknown = await archive.keep(wrong).catch((reason: unknown) => reason);

    expect(error).toMatchObject({ code: expect.stringMatching(/^SQLITE_/) as unknown });
    expect(String(error)).not.toContain("encrypted");
  });
});
