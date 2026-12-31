import type { Phase, PlayerAction } from "@whox-that/core/game";
import type { GameMessage, RoomMessage, ToServer } from "@whox-that/core/protocol";
import { type Nickname, nicknameText } from "@whox-that/core/shared";

/** A game by its id, or a room by its code. */
export type Place = Parameters<ToServer["watch"]>[0];

/** What this terminal knows about the place that it watches. */
export interface Situation {
  readonly place: Place;
  readonly room: RoomMessage | null;
  readonly game: GameMessage | null;
  /** The last message that wasn't sent because it may be offensive. */
  readonly offensive: PlayerAction | null;
  /** The time in the clock of the server. */
  readonly at: number;
}

/** The same situation if the message is late, or about another place. */
export function withRoom(now: Situation, room: RoomMessage): Situation {
  const isMine = "roomCode" in now.place && now.place.roomCode === room.code;
  if (!isMine || room.version < (now.room?.version ?? 0)) return now;
  // A new game comes right after this, in its own message.
  return { ...now, room, game: now.game?.id === room.gameId ? now.game : null, at: room.sentAt };
}

/** The same situation if the message is late, or about another game. */
export function withGame(now: Situation, game: GameMessage): Situation {
  const id = "gameId" in now.place ? now.place.gameId : now.room?.gameId;
  if (game.id !== id || game.version < (now.game?.version ?? 0)) return now;
  return { ...now, game, at: game.sentAt };
}

export const nameOf = (person: { readonly name: Nickname | null } | null) =>
  person?.name ? nicknameText(person.name, "en") : "Guest";
const RIVALS = { ai: "The AI", simple: "The simple rival" };
export const rivalOf = ({ rival }: GameMessage) => (rival.type === "person" ? nameOf(rival) : RIVALS[rival.type]);
export const hasStopped = ({ game }: Situation) => game?.rival.type === "ai" && game.rival.hasStopped;
const isResting = ({ game }: Situation) => game?.rival.type === "ai" && game.rival.isResting;

/** The name of a character, with the number of its card on the board of this person. */
export function cardOf({ characters, view }: GameMessage, id: string): string {
  const position = view.own.cards.findIndex(({ character }) => character === id);
  return `${characters.find((character) => character.id === id)?.name ?? ""} (card ${position + 1})`;
}

/** Such as "1:05". */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** What to tell a person whose turn it is, and what to tell the other one about them. */
const STEPS: Record<Exclude<Phase, "choosing">, readonly [own: string, rival: string]> = {
  asking: ["Write a question, or use /guess.", "has to ask"],
  answering: ["Write your answer, or use /dontknow.", "has to answer"],
  reviewing: ["Use /accept if the answer is good, or /better to ask for a better one.", "is reading the answer"],
  lowering: ["Lower cards with /lower, and end your turn with /end.", "is moving cards"],
  calling: ["Talk in your call. Here you can use /lower, /raise and /guess at any moment.", ""],
  ended: ["Play again with /rematch, or go out with /leave.", ""],
};

/** Null while the game hasn't arrived. */
export function waitingFor(now: Situation): string | null {
  const { room, game } = now;
  if (room && !room.rival) return `Waiting for a friend, who can join with the code ${room.code}.`;
  if (!game) return null;
  if (isResting(now)) {
    return "The AI can't play today. Go on with /simple, or use /quit and ask it with /tryagain tomorrow, within 24 hours.";
  }
  if (hasStopped(now)) {
    return "The AI doesn't answer. Ask it again with /tryagain, go on with /simple, or use /quit and come back within 24 hours.";
  }
  const { phase, toAct, own, history } = game.view;
  const rival = rivalOf(game);
  if (phase === "answering" && toAct === "player" && history.at(-1)?.type === "ready") {
    return "Answer with /yes, /no or /dontknow.";
  }
  if (phase !== "choosing") return toAct === "rival" ? `${rival} ${STEPS[phase][1]}.` : STEPS[phase][0];
  if (own.secret === null) return "Choose your character with /choose and the number of its card.";
  if (!room?.rival?.hasChosen) return `${rival} has to choose a character.`;
  return room.admin === "player" ? "Both have chosen. Start with /start." : `${rival} has to start the game.`;
}

/** What the game waits for, and how long is left. */
export function status(now: Situation): string {
  const deadline = now.game?.view.deadline ?? null;
  const step = waitingFor(now) ?? "Waiting for the server.";
  return deadline === null ? step : `${step} Time left: ${clock(deadline - now.at)}.`;
}

const COLUMNS = 3;

/** All the cards of this person, with their numbers. */
export function board(game: GameMessage): string[] {
  const { own, other } = game.view;
  const cells = own.cards.map(({ character, down }, position) => {
    const name = game.characters.find(({ id }) => id === character)?.name ?? "";
    return `${String(position + 1).padStart(2)} ${down ? "x" : " "} ${name}`;
  });
  const width = Math.max(...cells.map(({ length }) => length)) + 2;
  const rows = Array.from({ length: Math.ceil(cells.length / COLUMNS) }, (_, row) => {
    const inRow = cells.slice(row * COLUMNS, (row + 1) * COLUMNS);
    return inRow.map((cell) => cell.padEnd(width)).join("").trimEnd();
  });
  return [
    ...rows,
    `An x is a lowered card. Cards up: ${own.upCount} of yours, and ${other.upCount} of your rival's.`,
    ...(own.secret === null ? [] : [`Your character is ${cardOf(game, own.secret)}.`]),
  ];
}
