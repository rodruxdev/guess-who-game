import { z } from "zod";
import { type Character, characterSchema } from "@whox-that/core/characters";
import { CHARACTER_COUNT, type GameState } from "@whox-that/core/game";
import type { ChatMessage, ErrorReport } from "./types";

/** The part of `Storage` the session uses. */
export type SaveStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const SAVE_KEY = "whox-that.unfinished-game";

const sideSchema = z.enum(["player", "rival"]);
const countSchema = z.number().int().nonnegative();

const questionSchema = z.strictObject({
  type: z.literal("question"),
  id: countSchema,
  turnNumber: countSchema,
  side: sideSchema,
  text: z.string(),
  answers: z.array(z.string()),
  requests: z.array(z.string()),
  outcome: z.enum(["open", "accepted", "unknown", "unanswered", "unclear"]),
  clarification: z.string().optional(),
});

const guessSchema = z.strictObject({
  type: z.literal("guess"),
  id: countSchema,
  turnNumber: countSchema,
  side: sideSchema,
  character: z.string(),
  correct: z.boolean(),
});

const sideStateSchema = z.strictObject({
  secret: z.string().nullable(),
  positions: z.array(z.string()).length(CHARACTER_COUNT),
  down: z.array(z.boolean()).length(CHARACTER_COUNT),
  unknownCount: countSchema,
  missedTurns: countSchema,
  disconnectedAt: z.null(),
});

/** An unfinished game against the AI: other games are never saved here. */
const gameSchema = z.strictObject({
  mode: z.literal("ai"),
  aiSide: z.literal("rival"),
  timerMinutes: z.null(),
  callMode: z.literal(false),
  messageLimit: z.number().int().positive(),
  characters: z.array(z.string()).length(CHARACTER_COUNT),
  names: z.record(z.string(), z.array(z.string()).min(1)),
  phase: z.enum(["choosing", "asking", "answering", "reviewing", "lowering"]),
  firstTurn: sideSchema,
  turn: sideSchema,
  turnNumber: countSchema,
  sides: z.strictObject({ player: sideStateSchema, rival: sideStateSchema }),
  history: z.array(z.discriminatedUnion("type", [questionSchema, guessSchema])),
  messageCount: countSchema,
  invalidCount: countSchema,
  clarifyCount: countSchema,
  deadline: z.null(),
  aiIdleTurns: countSchema,
  aiLoweredThisTurn: z.boolean(),
  result: z.null(),
});

const pendingSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ask"), text: z.string() }),
  z.strictObject({ type: z.literal("answer"), text: z.string() }),
  z.strictObject({ type: z.literal("requestBetter"), text: z.string().optional() }),
]);

const messageSchema = z.union([
  z.strictObject({
    id: z.string(),
    role: z.enum(["player", "rival"]),
    text: z.string(),
    status: z.enum(["sent", "invalid"]),
  }),
  z.strictObject({
    id: z.string(),
    role: z.enum(["player", "rival", "system"]),
    key: z.enum([
      "event.turnStarted",
      "event.guessed",
      "event.rivalMovedCards",
      "event.ended",
      "chat.invalidMessage",
      "chat.dontKnow",
      "chat.requestBetter",
      "chat.askToClarify",
    ]),
    params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  }),
]);

const sameItems = (a: readonly string[], b: readonly string[]): boolean =>
  new Set(a).size === a.length && [...a].sort().join("\n") === [...b].sort().join("\n");

const saveSchema = z
  .strictObject({
    version: z.literal(1),
    savedAt: z.number(),
    characters: z.array(characterSchema).length(CHARACTER_COUNT),
    game: gameSchema,
    /** A player's message the rival hasn't reacted to yet. */
    pending: pendingSchema.nullable(),
    messages: z.array(messageSchema),
    messageNumber: countSchema,
  })
  .refine(({ characters, game }) => {
    const ids = characters.map(({ id }) => id);
    const { player, rival } = game.sides;
    const last = game.history.at(-1);
    const isOpen = last?.type === "question" && last.outcome === "open";
    const isChosen = (id: string | null) => id !== null && ids.includes(id);
    return (
      sameItems(game.characters, ids) &&
      sameItems(Object.keys(game.names), ids) &&
      sameItems(player.positions, ids) &&
      sameItems(rival.positions, ids) &&
      isChosen(rival.secret) &&
      (game.phase === "choosing" ? player.secret === null : isChosen(player.secret)) &&
      isOpen === (game.phase === "answering" || game.phase === "reviewing") &&
      (game.phase !== "lowering" || (last?.type === "question" && last.outcome === "accepted"))
    );
  }, "The parts of the saved game don't fit together");

export type SavedGame = z.infer<typeof saveSchema>;

type SaveFailure = Extract<ErrorReport["code"], "save_not_read" | "save_not_written">;

/** What goes into a save, as the session holds it. */
export interface GameToSave {
  readonly savedAt: number;
  readonly characters: readonly Character[];
  readonly game: GameState;
  readonly pending: SavedGame["pending"];
  readonly messages: readonly ChatMessage[];
  readonly messageNumber: number;
}

/**
 * One unfinished game in the browser. The player can open the browser's tools
 * and read the rival's character here, or edit the game. That is acceptable for
 * a game without accounts or stats; the server version must hold this state and
 * send the browser only `viewFor`.
 */
export function createSaves(
  storage: SaveStorage | undefined,
  report: (code: SaveFailure) => void = () => {},
) {
  const reported = new Set<SaveFailure>();
  /** Blocked storage fails at every move, so each problem is reported once. */
  const fail = (code: SaveFailure): void => {
    if (reported.has(code)) return;
    reported.add(code);
    report(code);
  };
  /** Storage can be full, blocked or missing. The game goes on without it. */
  const attempt = <T>(code: SaveFailure, run: (storage: SaveStorage) => T): T | null => {
    try {
      return run(storage ?? globalThis.localStorage);
    } catch {
      fail(code);
      return null;
    }
  };
  const clear = () =>
    void attempt("save_not_written", (storage) => storage.removeItem(SAVE_KEY));
  return {
    clear,
    write: (game: GameToSave) =>
      void attempt("save_not_written", (storage) =>
        storage.setItem(SAVE_KEY, JSON.stringify({ version: 1, ...game })),
      ),
    /** The saved game, or null. A save that can't be used is deleted. */
    read(): SavedGame | null {
      const text = attempt("save_not_read", (storage) => storage.getItem(SAVE_KEY));
      if (text === null) return null;
      try {
        return saveSchema.parse(JSON.parse(text));
      } catch {
        fail("save_not_read");
        clear();
        return null;
      }
    },
  };
}

/** For the error screen of the app, which has no session to ask. */
export const hasUnfinishedGame = (storage?: SaveStorage): boolean =>
  createSaves(storage).read() !== null;
