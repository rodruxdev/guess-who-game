import { type Character, namesFor } from "@whox-that/core/characters";
import {
  type Action,
  applyAction,
  applyPlayerAction,
  createGame,
  createRematch,
  type GameState,
  otherSide,
  type PlayerAction,
  type Rejection,
  type Side,
  type TimerMinutes,
} from "@whox-that/core/game";
import type { ErrorCode, Reply, RoomMessage } from "@whox-that/core/protocol";
import type { Language, Nickname } from "@whox-that/core/shared";
import { apply, type Match, showAction } from "../games";

/** Change it whenever `Room`, `Match` or the state of the rules changes. A server only reads the rooms with its number. */
export const ROOM_FORMAT = 4;

/** Later than this without the admin, the other person is the admin. */
const ADMIN_WAIT_MS = 2 * 60_000;
/** After the last person leaves, or after a game ends without a rematch. */
const CLOSE_MS = 30 * 60_000;
/** How often to check that the servers of the connections are still running. */
const CHECK_SERVERS_MS = 30_000;

const SIDES: readonly Side[] = ["player", "rival"];

export interface RoomSettings {
  /** Of the chat. */
  readonly language: Language;
  readonly timerMinutes: TimerMinutes | null;
  readonly callMode: boolean;
}

export interface RoomPerson {
  readonly personId: string;
  readonly name: Nickname | null;
  /** `<server>/<socket>` of their live connection, or null. */
  readonly connection: string | null;
  /** Since when they have no connection. Null with one. */
  readonly awaySince: number | null;
  readonly wantsRematch: boolean;
}

/** Two friends and their current game, always saved together. `messagesOf` builds what each one may see. */
export interface Room {
  readonly code: string;
  /** Grows by one with each save. */
  readonly version: number;
  readonly settings: RoomSettings;
  /** By their side in the state of the game. Who creates the room is the "player". */
  readonly people: Readonly<Record<Side, RoomPerson | null>>;
  readonly admin: Side;
  /** Null until two people are here. After the end it stays until somebody else joins or both want a rematch. */
  readonly game: Match | null;
  /** When the game ended. */
  readonly endedAt: number | null;
  /** Since when nobody has a connection. Null if somebody has one. */
  readonly emptySince: number | null;
}

/** What a new game needs and can't be worked out from the room. */
export interface Deal {
  readonly id: string;
  readonly characters: readonly Character[];
  readonly random: () => number;
}

export type Refusal = Extract<Reply, { ok: false }>;

export const refusal = (code: Exclude<ErrorCode, "rejected">): Refusal => ({ ok: false, error: { code } });
const rejected = (rejection: Rejection): Refusal => ({ ok: false, error: { code: "rejected", rejection } });

/* ---- What a room tells ---- */

export function stateOf({ game }: Room): RoomMessage["state"] {
  if (game === null) return "waiting";
  const { phase } = game.state;
  return phase === "choosing" || phase === "ended" ? phase : "playing";
}

export const sideOf = ({ people }: Room, personId: string): Side | null =>
  SIDES.find((side) => people[side]?.personId === personId) ?? null;

const isConnected = ({ people }: Room, side: Side): boolean => (people[side]?.connection ?? null) !== null;

const serverOf = (connection: string): string => connection.slice(0, connection.indexOf("/"));

/** The servers of its connections. */
export const serversOf = ({ people }: Room): readonly string[] =>
  SIDES.flatMap((side) => {
    const connection = people[side]?.connection;
    return connection ? [serverOf(connection)] : [];
  });

/** Null unless the admin is away and there is somebody else, who also has to be connected at that moment. */
export function adminChangeAt(room: Room): number | null {
  const { people, admin } = room;
  const awaySince = people[admin]?.awaySince ?? null;
  if (awaySince === null || people[otherSide(admin)] === null || stateOf(room) === "playing") return null;
  return awaySince + ADMIN_WAIT_MS;
}

const closingTimes = ({ emptySince, endedAt }: Room): readonly number[] =>
  [emptySince, endedAt].flatMap((since) => (since === null ? [] : [since + CLOSE_MS]));

/** When it closes if nothing else happens. Who receives this is connected, so only the end of a game counts. */
export const closesAt = (room: Room): number | null => closingTimes(room)[0] ?? null;

/* ---- Pieces of the steps ---- */

const newPerson = (personId: string, name: Nickname | null, now: number): RoomPerson => ({
  personId,
  name,
  connection: null,
  awaySince: now,
  wantsRematch: false,
});

function changePerson(room: Room, side: Side, changes: Partial<RoomPerson>): Room {
  const person = room.people[side];
  return person ? { ...room, people: { ...room.people, [side]: { ...person, ...changes } } } : room;
}

/** Starts to count when nobody is connected, or goes on. */
const countEmpty = (room: Room, now: number): Room => ({
  ...room,
  emptySince: SIDES.some((side) => isConnected(room, side)) ? null : (room.emptySince ?? now),
});

const withGame = (room: Room, game: Match, now: number): Room => ({
  ...room,
  game,
  endedAt: game.state.phase === "ended" ? now : null,
});

function dealGame(room: Room, { id, characters }: Deal, state: GameState): Room {
  const people = SIDES.reduce((dealt, side) => changePerson(dealt, side, { wantsRematch: false }), room);
  return { ...people, game: { id, characters, state, messages: [] }, endedAt: null };
}

const castOf = ({ characters }: Deal) => ({ characters: characters.map(({ id }) => id), names: namesFor(characters) });

/** The rules count since when a person is away, but only while a game is being played. */
function tellRules(room: Room, side: Side, now: number): Room {
  const { game } = room;
  if (!game || stateOf(room) !== "playing") return room;
  const isAway = !isConnected(room, side);
  if (isAway === (game.state.sides[side].disconnectedAt !== null)) return room;
  const action: Action = { type: isAway ? "disconnect" : "reconnect" };
  return { ...room, game: apply(game, side, action, now) };
}

/* ---- The steps. Each one returns the same room if there is nothing to change ---- */

export const createRoom = (
  code: string,
  personId: string,
  name: Nickname | null,
  settings: RoomSettings,
  now: number,
): Room => ({
  code,
  version: 1,
  settings,
  people: { player: newPerson(personId, name, now), rival: null },
  admin: "player",
  game: null,
  endedAt: null,
  emptySince: now,
});

export function join(room: Room, personId: string, name: Nickname | null, deal: Deal, now: number): Room | Refusal {
  if (sideOf(room, personId)) return room;
  const side = SIDES.find((each) => room.people[each] === null);
  if (!side) return refusal("room_full");
  const people = { ...room.people, [side]: newPerson(personId, name, now) };
  // In an empty room, who joins has the whole time to connect.
  const joined = countEmpty({ ...room, people, emptySince: null }, now);
  if (people[otherSide(side)] === null) return { ...joined, admin: side };
  const { timerMinutes, callMode } = room.settings;
  // The new game replaces one that has ended, so who joins never sees it.
  return dealGame(joined, deal, createGame({ ...castOf(deal), mode: "human", timerMinutes, callMode }, deal.random));
}

export function connect(room: Room, side: Side, connection: string, now: number): Room {
  if (room.people[side]?.connection === connection) return room;
  return tellRules(countEmpty(changePerson(room, side, { connection, awaySince: null }), now), side, now);
}

/** Does nothing if nobody has this connection now, such as when they already have another one. */
export function disconnect(room: Room, connection: string, now: number): Room {
  const side = SIDES.find((each) => room.people[each]?.connection === connection);
  if (!side) return room;
  return tellRules(countEmpty(changePerson(room, side, { connection: null, awaySince: now }), now), side, now);
}

/** The person of this side has signed in, and now they are their account. Nobody can be on both sides. */
export const handOver = (room: Room, side: Side, to: string): Room =>
  sideOf(room, to) ? room : changePerson(room, side, { personId: to });

/** With `mayBeOffensive`, the text of the action has a mark. */
export function act(
  room: Room,
  side: Side,
  action: PlayerAction,
  mayBeOffensive: boolean,
  now: number,
): Room | Refusal {
  const { game } = room;
  if (!game) return refusal("not_available");
  const attempt = applyPlayerAction(game.state, side, action, { now });
  if (!attempt.ok) return rejected(attempt.rejection);
  const said = showAction(game, side, action, mayBeOffensive ? "may_be_offensive" : "sent");
  return withGame(room, apply(said, side, action, now), now);
}

export function start(room: Room, side: Side, now: number): Room | Refusal {
  const { game, admin } = room;
  if (side !== admin) return refusal("not_admin");
  // A game starts with both here, also for the rules.
  if (!game || !SIDES.every((each) => isConnected(room, each))) return refusal("not_available");
  const attempt = applyAction(game.state, side, { type: "start" }, { now });
  if (!attempt.ok) return rejected(attempt.rejection);
  return withGame(room, apply(game, side, { type: "start" }, now), now);
}

/** While playing, it only gives up. */
export function leave(room: Room, side: Side, now: number): Room {
  const { game, endedAt, people } = room;
  const state = stateOf(room);
  if (game && state === "playing") return withGame(room, apply(game, side, { type: "surrender" }, now), now);
  const other = otherSide(side);
  // Who stays can still look at a game that has ended.
  const staysGame = state === "ended" && people[other] !== null;
  return {
    ...countEmpty({ ...room, people: { ...people, [side]: null } }, now),
    admin: other,
    game: staysGame ? game : null,
    endedAt: staysGame ? endedAt : null,
  };
}

/**
 * Ends the game without a winner, and both know who did it. After the end it changes nothing and nobody is told, but
 * the copy is saved with the report. So nobody can avoid one by giving up.
 */
export function report(room: Room, side: Side, now: number): Room | Refusal {
  const { game } = room;
  const state = stateOf(room);
  if (game && state === "ended") return { ...room };
  if (!game || state !== "playing") return refusal("not_available");
  return withGame(room, apply(game, side, { type: "report" }, now), now);
}

export function rematch(room: Room, side: Side, deal: Deal): Room | Refusal {
  const { game, people } = room;
  const other = people[otherSide(side)];
  if (!game || !other || stateOf(room) !== "ended") return refusal("not_available");
  if (other.wantsRematch) return dealGame(room, deal, createRematch(game.state, deal.random, castOf(deal)));
  return people[side]?.wantsRematch ? room : changePerson(room, side, { wantsRematch: true });
}

/* ---- What time does ---- */

/** Applies everything that is due. Every change runs it before its own step. */
export function settle(room: Room, now: number, isAlive: (server: string) => boolean): Room | "closed" {
  let settled = room;
  for (const side of SIDES) {
    const connection = room.people[side]?.connection;
    if (connection && !isAlive(serverOf(connection))) settled = disconnect(settled, connection, now);
  }

  const changeAt = adminChangeAt(settled);
  const other = otherSide(settled.admin);
  if (changeAt !== null && now >= changeAt && isConnected(settled, other)) settled = { ...settled, admin: other };

  const { game } = settled;
  const deadline = game?.state.deadline ?? null;
  if (game && deadline !== null && now >= deadline) {
    // Any side may send it.
    settled = withGame(settled, apply(game, "player", { type: "tick" }, now), now);
  }

  return closingTimes(settled).some((at) => now >= at) ? "closed" : settled;
}

/** When `settle` may have something to do again. */
export function nextDue(room: Room, now: number): number {
  const isSomebodyHere = SIDES.some((side) => isConnected(room, side));
  // Without the other person, the admin can't change, however late it is.
  const changeAt = isConnected(room, otherSide(room.admin)) ? adminChangeAt(room) : null;
  const deadline = room.game?.state.deadline ?? null;
  return Math.min(
    ...closingTimes(room),
    ...(isSomebodyHere ? [now + CHECK_SERVERS_MS] : []),
    ...(changeAt === null ? [] : [changeAt]),
    ...(deadline === null ? [] : [deadline]),
  );
}
