import { namesFor } from "@whox-that/core/characters";
import { createGame, type GameSetup, type GameState, summarize, viewFor } from "@whox-that/core/game";
import type { GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { BRAM, CAST, MIRA, play } from "@whox-that/core/rival/testing";
import type { Situation } from "./situation";

/** The person has the first turn. Their card 1 is Mira Vale, 2 is Bram Oldfield and 3 is ExtraA. */
export const newState = (setup: Partial<GameSetup> = {}): GameState =>
  createGame({ characters: CAST.map(({ id }) => id), names: namesFor(CAST), mode: "human", ...setup }, () => 0);

/** The person is Mira Vale, and the rival is Bram Oldfield. */
export function started(setup: Partial<GameSetup> = {}): GameState {
  const state = play(
    newState(setup),
    ["player", { type: "choose", character: MIRA.id }],
    ["rival", { type: "choose", character: BRAM.id }],
  );
  return state.mode === "ai" ? state : play(state, ["player", { type: "start" }]);
}

export const gameOf = (state: GameState, changes: Partial<GameMessage> = {}): GameMessage => ({
  id: "game-1",
  version: 1,
  sentAt: 0,
  language: "en",
  characters: CAST,
  view: viewFor(state, "player"),
  messages: [],
  rival: state.mode === "ai" ? { type: "simple" } : { type: "person", name: "koala" },
  rivalTyping: false,
  hasAiAnswers: false,
  summary: summarize(state),
  ...changes,
});

const ME = { name: null, connected: true, hasChosen: false, wantsRematch: false };
export const ANA = { ...ME, name: "koala" } as const;

export const roomOf = (changes: Partial<RoomMessage> = {}): RoomMessage => ({
  code: "AB2XYZ",
  version: 1,
  sentAt: 0,
  settings: { language: "en", timerMinutes: null, callMode: false },
  state: "waiting",
  gameId: null,
  player: ME,
  rival: null,
  admin: "player",
  adminChangeAt: null,
  closesAt: null,
  ...changes,
});

export const situationOf = (changes: Partial<Situation> = {}): Situation => ({
  place: { roomCode: "AB2XYZ" },
  room: null,
  game: null,
  offensive: null,
  at: 0,
  ...changes,
});
