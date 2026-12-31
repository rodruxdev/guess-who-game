import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FinishedGame, Report } from "../records";
import { createArchive } from "./index";
import { inFile, rowsIn } from "./testing";

const TABLES = join(import.meta.dirname, "../../migrations");

const GAME: FinishedGame = {
  type: "game",
  id: "game-1",
  endedAt: Date.UTC(2026, 11, 29),
  rival: "friend",
  callMode: true,
  language: null,
  winner: null,
  reason: "unknown_answers",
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
  id: "game-1/m3",
  reportedAt: Date.UTC(2026, 11, 29),
  reason: "wrong_answer",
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

function openArchive(url = urlOf("test.db"), tables = TABLES) {
  const archive = createArchive({ url, tables });
  opened.push(archive);
  return archive;
}

/** Looks at the file without the archive. */
const rowsOf = (table: string) => rowsIn(urlOf("test.db"), table);

/** As Better Auth does it. The archive creates the tables before. */
async function addAccounts(archive: ReturnType<typeof createArchive>, ...ids: string[]) {
  await archive.reports();
  await inFile(urlOf("test.db"), async (client) => {
    for (const id of ids) {
      await client.execute(
        `INSERT INTO accounts (id, name, email, email_verified, created_at, updated_at)
          VALUES ('${id}', '', '${id}@example.com', 1, 0, 0)`,
      );
    }
  });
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
        language: null,
        winner: null,
        reason: "unknown_answers",
        turns: 7,
        ...WITHOUT_AI,
      },
    ]);
    expect(await archive.reports()).toEqual([REPORT]);
  });

  it("keeps the numbers of the AI in their own columns", async () => {
    const archive = openArchive();

    await archive.keep({ ...GAME, rival: "ai", language: "pt", ai: AI });

    expect(await rowsOf("finished_games")).toMatchObject([
      {
        rival: "ai",
        language: "pt",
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

  it("adds each game to the totals of its accounts once, also when two servers keep it at the same moment", async () => {
    const archives = [openArchive(), openArchive()] as const;
    const [archive] = archives;
    await addAccounts(archive, "ana", "ben");
    const won = { ...GAME, accounts: [{ account: "ana", result: "win" }, { account: "ben", result: "loss" }] } as const;
    const drawn = { ...GAME, id: "game-2", rival: "ai", accounts: [{ account: "ana", result: "draw" }] } as const;

    await Promise.all(archives.map((each) => each.keep(won)));
    for (const game of [drawn, won, { ...won, id: "game-3" }, { ...GAME, id: "game-4" }]) await archive.keep(game);

    const none = { wins: 0, losses: 0, draws: 0 };
    expect(await archive.totalsOf("ana")).toEqual({ simple: none, friend: { ...none, wins: 2 }, ai: { ...none, draws: 1 } });
    expect(await archive.totalsOf("ben")).toEqual({ simple: none, friend: { ...none, losses: 2 }, ai: none });
    expect(await rowsOf("finished_games")).toHaveLength(4);
  });

  it("has no totals for an account that was deleted, but keeps the game", async () => {
    const archive = openArchive();
    await addAccounts(archive, "ana");
    const game = { ...GAME, accounts: [{ account: "gone", result: "win" }, { account: "ana", result: "loss" }] } as const;

    await archive.keep(game);
    expect(await rowsOf("totals")).toMatchObject([{ account_id: "ana", rival: "friend", losses: 1 }]);
    await archive.forgetTotals("ana");

    expect(await rowsOf("totals")).toEqual([]);
    expect(await rowsOf("finished_games")).toHaveLength(1);
  });

  it("forgets the sessions and the links whose time is over", async () => {
    const archive = openArchive();
    await archive.reports();
    await inFile(urlOf("test.db"), async (client) => {
      for (const expiresAt of [1_000, 3_000]) {
        const values = `('${expiresAt}', '${expiresAt}', 'x', ${expiresAt}, 0, 0)`;
        await client.execute(
          `INSERT INTO sessions (id, token, account_id, expires_at, created_at, updated_at) VALUES ${values}`,
        );
        await client.execute(
          `INSERT INTO verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES ${values}`,
        );
      }
    });

    await archive.forgetSessions(2_000);

    for (const table of ["sessions", "verifications"]) expect(await rowsOf(table)).toMatchObject([{ expires_at: 3_000 }]);
  });

  it("forgets the totals that lost their account", async () => {
    const archive = openArchive();
    await archive.reports();
    await inFile(urlOf("test.db"), async (client) => {
      await client.execute("INSERT INTO accounts VALUES ('ana', '', 'ana@example.com', 1, null, 0, 0)");
      for (const id of ["ana", "gone"]) await client.execute(`INSERT INTO totals VALUES ('${id}', 'ai', 1, 0, 0)`);
    });

    await archive.forgetSessions(0);

    expect(await rowsOf("totals")).toMatchObject([{ account_id: "ana" }]);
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
    expect(await rowsOf("__drizzle_migrations")).toHaveLength(5);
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

it("opens a database from when an account had a language, and keeps the account with its totals", async () => {
  // Only the migrations of that time.
  const before = join(folder, "before");
  await cp(TABLES, before, { recursive: true });
  const journal = join(before, "meta/_journal.json");
  const { entries, ...others } = JSON.parse(await readFile(journal, "utf8")) as { entries: unknown[] };
  await writeFile(journal, JSON.stringify({ ...others, entries: entries.slice(0, 4) }));
  const old = openArchive(urlOf("test.db"), before);
  await old.reports();
  const account = { id: "ana", name: "Ana", email: "code", email_verified: 1, image: null, created_at: 1, updated_at: 2 };
  await inFile(urlOf("test.db"), (client) =>
    client.execute(
      `INSERT INTO accounts (id, name, email, email_verified, language, created_at, updated_at)
        VALUES ('ana', 'Ana', 'code', 1, 'pt', 1, 2)`,
    ),
  );
  const played = { rival: "simple", accounts: [{ account: "ana", result: "win" }] } as const;
  await old.keep({ ...GAME, ...played });
  await old.close();

  const now = openArchive();
  await now.keep({ ...GAME, ...played, id: "game-2" });

  expect(await rowsOf("accounts")).toEqual([account]);
  expect((await now.totalsOf("ana")).simple).toEqual({ wins: 2, losses: 0, draws: 0 });
});
