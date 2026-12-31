import { CHARACTER_COUNT, DEFAULT_MESSAGE_LIMIT, TIMER_MINUTES } from "./limits";
import { hasWords } from "./names";
import { otherSide } from "./rules";
import type { GameSetup, GameState, Side, SideState } from "./types";

/** Returns numbers in [0, 1), like Math.random. */
type Random = () => number;

/** Throws on an invalid setup: that is a caller's mistake, not a move. */
export function createGame(setup: GameSetup, random: Random): GameState {
  const firstTurn = random() < 0.5 ? "player" : "rival";
  return build(setup, firstTurn, random);
}

/** Same settings, the other side starts. Pass `cast` to draw new characters. */
export function createRematch(
  previous: GameState,
  random: Random,
  cast: Pick<GameSetup, "characters" | "names"> = previous,
): GameState {
  if (previous.phase !== "ended") throw new Error("The previous game is still being played");
  const { mode, timerMinutes, callMode } = previous;
  const setup: GameSetup = {
    characters: cast.characters,
    names: cast.names,
    mode,
    aiSide: previous.aiSide ?? undefined,
    timerMinutes,
    callMode,
    messageLimit: previous.messageLimit ?? undefined,
  };
  return build(setup, otherSide(previous.firstTurn), random);
}

function build(setup: GameSetup, firstTurn: Side, random: Random): GameState {
  validate(setup);
  const { mode, timerMinutes = null, callMode = false } = setup;
  const isAi = mode === "ai";
  const characters = [...setup.characters];
  const newSide = (): SideState => ({
    secret: null,
    positions: shuffle(characters, random),
    down: characters.map(() => false),
    unknownCount: 0,
    missedTurns: 0,
    disconnectedAt: null,
  });
  return {
    mode,
    aiSide: isAi ? (setup.aiSide ?? "rival") : null,
    timerMinutes,
    callMode,
    messageLimit: isAi ? (setup.messageLimit ?? DEFAULT_MESSAGE_LIMIT) : null,
    characters,
    names: Object.fromEntries(characters.map((id) => [id, [...(setup.names[id] ?? [])]])),
    phase: "choosing",
    firstTurn,
    turn: firstTurn,
    turnNumber: 0,
    sides: { player: newSide(), rival: newSide() },
    history: [],
    messageCount: 0,
    invalidCount: 0,
    clarifyCount: 0,
    deadline: null,
    aiIdleTurns: 0,
    aiLoweredThisTurn: false,
    result: null,
  };
}

function validate(setup: GameSetup): void {
  const { characters, names, mode, timerMinutes = null, callMode = false } = setup;
  const { messageLimit = DEFAULT_MESSAGE_LIMIT } = setup;
  const check = (valid: boolean, problem: string) => {
    if (!valid) throw new Error(`Invalid game setup: ${problem}`);
  };
  check(
    characters.length === CHARACTER_COUNT && new Set(characters).size === CHARACTER_COUNT,
    `needs ${CHARACTER_COUNT} different characters`,
  );
  // Without a usable name, an answer could give the character away unnoticed.
  const unnamed = characters.find((id) => !names[id]?.length || !names[id].every(hasWords));
  check(unnamed === undefined, `missing or empty name for ${unnamed}`);
  check(
    timerMinutes === null || TIMER_MINUTES.includes(timerMinutes),
    `the timer must be null or one of these minutes: ${TIMER_MINUTES.join(", ")}`,
  );
  check(mode !== "ai" || timerMinutes === null, "AI games have no timer");
  check(!callMode || mode === "human", "call mode is only for games between people");
  check(!callMode || timerMinutes === null, "call mode has no timer");
  check(Number.isInteger(messageLimit) && messageLimit > 0, "the message limit must be 1 or more");
}

function shuffle(items: readonly string[], random: Random): string[] {
  const rest = [...items];
  const shuffled: string[] = [];
  while (rest.length > 0) shuffled.push(...rest.splice(Math.floor(random() * rest.length), 1));
  return shuffled;
}
