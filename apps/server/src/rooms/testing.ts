import { type Character, conceptTruth, factsOf, questionsFor } from "@whox-that/core/characters";
import type { PlayerAction } from "@whox-that/core/game";
import { type GameMessage, toBrowserSchemas } from "@whox-that/core/protocol";
import { BRAM, CAST } from "@whox-that/core/rival/testing";
import type { Nickname } from "@whox-that/core/shared";
import { expect } from "vitest";
import type { HandOver, Place, Plan } from "../games";
import { MemorySaved, newParts } from "../games/testing";
import { createReporter, decrypt, type Report, type ReportContent, reportContentSchema } from "../records";
import { newCode } from "./code";
import type { RoomMessages } from "./messages";
import type { Room } from "./room";
import { createRooms, type NewRoom, type Rooms, type RoomsOptions } from "./rooms";
import type { RoomStore } from "./store";

export class MemoryRoomStore extends MemorySaved<Room, "room"> implements RoomStore {
  create = (room: Room, personId: string, previous: Place | null, plan: Plan<"room">) =>
    Promise.resolve(this.writeNew({ type: "room", id: room.code }, room, personId, previous, plan));

  save = async (room: Room, plan: Plan<"room">, entering?: string) => {
    if (!(await this.writeNext(room.code, room, plan))) return false;
    if (entering) this.places.set(entering, { type: "room", id: room.code });
    return true;
  };

  handOver = (room: Room, plan: Plan<"room">, handOver: HandOver) =>
    this.writeHandedOver({ type: "room", id: room.code }, room, plan, handOver);

  lookLater = (room: Room, due: number) => {
    if (this.read(room.code)?.version !== room.version) return Promise.resolve(false);
    this.work.set(`room:${room.code}`, due);
    return Promise.resolve(true);
  };

  remove = (room: Room) => {
    if (this.read(room.code)?.version !== room.version) return Promise.resolve(false);
    this.erase(room.code);
    return Promise.resolve(true);
  };
}

const REPORTS_KEY = Buffer.alloc(32, 1);

export const contentOf = ({ id, text }: Report): ReportContent =>
  reportContentSchema.parse(JSON.parse(decrypt(REPORTS_KEY, id, text)));

/** The part of a server that runs rooms, with everything it logs and delivers. Every server is alive. */
export function newRooms({ random, ...options }: Partial<RoomsOptions> = {}) {
  const { logs, delivered, parts } = newParts(random);
  const rooms = createRooms({
    store: new MemoryRoomStore(),
    newCode,
    aliveAmong: (servers) => Promise.resolve(new Set(servers)),
    newReport: createReporter(REPORTS_KEY),
    ...parts,
    ...options,
  });
  return { rooms, logs, delivered };
}

export const ANA = "id-of-ana";
export const BEN = "id-of-ben";
export const EVE = "id-of-eve";
export type Person = typeof ANA | typeof BEN | typeof EVE;
export const NICKNAMES: Readonly<Record<Person, Nickname>> = { [ANA]: "koala", [BEN]: "lynx", [EVE]: "panda" };

export const OK = { ok: true };
export const refused = (code: string) => ({ ok: false, error: { code } });
export const rejected = (code: string) => ({ ok: false, error: { code: "rejected", rejection: { code } } });

type Friend = typeof ANA | typeof BEN;

/** What Ana and Ben choose. */
export const CHOSEN = { [ANA]: CAST[0]!, [BEN]: CAST[1]! };

/** What a person receives, only if the browser would accept it. */
export async function seen(rooms: Rooms, personId: Person, code: string): Promise<RoomMessages> {
  const messages = await rooms.messagesFor(personId, code);
  return {
    room: toBrowserSchemas.room.parse(messages?.room),
    game: toBrowserSchemas.game.nullable().parse(messages?.game),
  };
}

export async function gameSeen(rooms: Rooms, personId: Person, code: string) {
  const { game } = await seen(rooms, personId, code);
  if (!game) throw new Error("There is no game");
  return game;
}

/** Ana and Ben may never see the character of the other one, outside the 24 cards that everyone knows. */
export async function expectNoLeak(rooms: Rooms, code: string) {
  for (const [person, other] of [[ANA, BEN], [BEN, ANA]] as const) {
    const { room, game } = await seen(rooms, person, code);
    if (!game) throw new Error("There is no game");
    const { characters, view, ...rest } = game;
    const { own, ...others } = view;
    expect(characters).toHaveLength(own.cards.length);
    const text = JSON.stringify({ room, others, rest }).toLowerCase();
    expect(text).not.toContain(CHOSEN[other].id.toLowerCase());
    expect(text).not.toContain(CHOSEN[other].name.toLowerCase());
  }
}

/** Their connection in the server "one", unless a test needs another one. */
export const connectionOf = (personId: Person, server = "one") => `${server}/socket-of-${NICKNAMES[personId]}`;

export async function watch(rooms: Rooms, personId: Person, code: string, server?: string) {
  expect(await rooms.watch(personId, code, connectionOf(personId, server))).toEqual(OK);
}

export async function goAway(rooms: Rooms, personId: Person, code: string) {
  expect(await rooms.connectionClosed(code, connectionOf(personId))).toEqual(OK);
}

/** A room where only Ana is, connected. */
export async function anasRoom(rooms: Rooms, settings: Partial<NewRoom> = {}): Promise<string> {
  const code = await rooms.create(ANA, {
    timerMinutes: null,
    callMode: false,
    nickname: NICKNAMES[ANA],
    ...settings,
  });
  await watch(rooms, ANA, code);
  return code;
}

export async function enter(rooms: Rooms, personId: Person, code: string) {
  expect(await rooms.join(personId, code, NICKNAMES[personId])).toEqual(OK);
  await watch(rooms, personId, code);
}

export async function act(rooms: Rooms, personId: Person, code: string, action: PlayerAction) {
  expect(await rooms.act(personId, code, action)).toEqual(OK);
}

export const ASK = { type: "askReady", question: "hairPresent:no" } as const;
export const YES = { type: "answerReady", answer: "yes" } as const;

const truthOf = (character: Character, code: string) => conceptTruth(character, { any: factsOf(code) });

/** What an honest person does next after the start, who knows only what they receive. */
export function nextAction({ view, characters }: GameMessage): PlayerAction {
  const find = (id: string | null) => characters.find((character) => character.id === id)!;
  const asked = view.history.filter((entry) => entry.type === "ready");
  const own = asked.filter(({ side }) => side === "player");
  if (view.phase === "answering") {
    const truth = truthOf(find(view.own.secret), asked.at(-1)!.question);
    return truth === null ? { type: "dontKnow" } : { type: "answerReady", answer: truth ? "yes" : "no" };
  }
  if (view.phase === "asking") {
    const guessed = view.history.flatMap((entry) => (entry.type === "guess" && entry.side === "player" ? [entry.character] : []));
    const possible = view.own.cards.filter(({ character, down }) => !down && !guessed.includes(character));
    const left = possible.map(({ character }) => find(character));
    const useful = questionsFor(left).filter(
      ({ code }) => !own.some(({ question }) => question === code) && left.some((one) => truthOf(one, code) === false),
    );
    // The first time, one that Ben can't answer, so the game has the three answers.
    const next = own.length === 0 ? useful.find(({ code }) => truthOf(BRAM, code) === null) : useful[0];
    return next ? { type: "askReady", question: next.code } : { type: "guess", character: left[0]!.id };
  }
  const { question, answer } = own.at(-1)!;
  const position = view.own.cards.findIndex(
    ({ character, down }) => !down && truthOf(find(character), question) === (answer === "no"),
  );
  return position >= 0 ? { type: "setCard", position, down: true } : { type: "endTurn" };
}

export async function choose(rooms: Rooms, code: string) {
  for (const person of [ANA, BEN] as const) {
    await act(rooms, person, code, { type: "choose", character: CHOSEN[person].id });
  }
}

/** A room where Ana, the admin, and Ben have to choose. */
export async function twoFriends(rooms: Rooms, settings?: Partial<NewRoom>): Promise<string> {
  const code = await anasRoom(rooms, settings);
  await enter(rooms, BEN, code);
  return code;
}

/** Ana and Ben, first the one who has the turn. */
export async function inTurn(rooms: Rooms, code: string): Promise<[Friend, Friend]> {
  return (await gameSeen(rooms, ANA, code)).view.turn === "player" ? [ANA, BEN] : [BEN, ANA];
}

/** A room where Ana and Ben are playing. */
export async function playing(rooms: Rooms, settings?: Partial<NewRoom>): Promise<string> {
  const code = await twoFriends(rooms, settings);
  await choose(rooms, code);
  expect(await rooms.start(ANA, code)).toEqual(OK);
  return code;
}
