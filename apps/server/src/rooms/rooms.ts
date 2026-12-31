import { randomUUID } from "node:crypto";
import type { PlayerAction, Side } from "@whox-that/core/game";
import type { Reply } from "@whox-that/core/protocol";
import type { Nickname } from "@whox-that/core/shared";
import { type Cards, finishedGame, type Log, lookForWork, type Plan, type Work } from "../games";
import type { Entry, Recorder } from "../records";
import { messagesOf, type RoomMessages } from "./messages";
import {
  act,
  connect,
  createRoom,
  type Deal,
  disconnect,
  handOver,
  join,
  leave,
  nextDue,
  refusal,
  type Refusal,
  rematch,
  type Room,
  type RoomSettings,
  serversOf,
  settle,
  sideOf,
  start,
} from "./room";
import type { RoomStore } from "./store";

/** How long a server has a room for itself to do what is due. If it dies, another one does it after this. */
const LEASE_MS = 10_000;
/** A room closes much earlier by itself. This only cleans what no server closed. */
const DELETE_MS = 24 * 60 * 60_000;

/** How many times a change starts again because another one came first, or a new code because it is taken. */
const MAX_TRIES = 5;

export interface RoomsOptions {
  readonly store: RoomStore;
  readonly cards: Cards;
  readonly now: () => number;
  /** Numbers in [0, 1). */
  readonly random: () => number;
  readonly newCode: () => string;
  /** The ones of these servers that are still running. */
  readonly aliveAmong: (servers: readonly string[]) => Promise<ReadonlySet<string>>;
  /** Receives the games that have ended, already saved in the outbox. */
  readonly deliver: Recorder["deliver"];
  readonly log: Log;
}

export interface NewRoom extends RoomSettings {
  readonly nickname: Nickname | null;
}

const OK: Reply = { ok: true };
const NOT_FOUND = refusal("room_not_found");

const planFor = (room: Room, at: number): Plan<"room"> => ({
  deleteAt: at + DELETE_MS,
  work: { room: nextDue(room, at) },
});

/** While a game ends, its two people are still in the room. */
const finishedIn = (before: Room, after: Room, at: number) =>
  finishedGame(before.game, after.game, {
    rival: "friend",
    language: null,
    endedAt: at,
    people: { player: after.people.player?.personId, rival: after.people.rival?.personId },
  });

/** Runs the friend rooms and their games. Who asks has already been recognized. */
export function createRooms(options: RoomsOptions) {
  const { store, cards, now, random, newCode, aliveAmong, deliver, log } = options;
  const stopping = new AbortController();
  let looking = Promise.resolve();

  async function save(room: Room, at: number, entries: readonly Entry[], entering?: string): Promise<boolean> {
    const next = { ...room, version: room.version + 1 };
    const isSaved = await store.save(next, { ...planFor(room, at), entries }, entering);
    if (isSaved) deliver(entries);
    return isSaved;
  }

  async function isPlaceOf(personId: string, code: string): Promise<boolean> {
    const place = await store.placeOf(personId);
    return place?.type === "room" && place.id === code;
  }

  /**
   * Applies what is due and then a step to the newest version of a room, and saves both together. The
   * step can run several times. If it is refused, what was due is saved anyway. If somebody is `entering`, the
   * room is their new place.
   */
  async function change(
    code: string,
    step: (room: Room, at: number) => Room | Refusal,
    entering?: string,
  ): Promise<Reply> {
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const room = await store.load(code);
      if (!room) return NOT_FOUND;
      const at = now();
      // Only the pending work asks which servers are running.
      const settled = settle(room, at, () => true);
      if (settled === "closed") {
        if (await store.remove(room)) return NOT_FOUND;
        continue;
      }
      // The game can end because of the time, and also because of the step.
      const due = finishedIn(room, settled, at);
      const result = step(settled, at);
      if ("ok" in result) {
        if (settled === room || (await save(settled, at, due))) return result;
      } else if (result === room && (!entering || (await isPlaceOf(entering, code)))) return OK;
      else {
        const entries = [...due, ...finishedIn(settled, result, at)];
        if (await save(result, at, entries, entering)) return OK;
      }
    }
    throw new Error("Other changes always came first");
  }

  const changeOwn = (
    personId: string,
    code: string,
    step: (room: Room, side: Side, at: number) => Room | Refusal,
  ): Promise<Reply> =>
    change(code, (room, at) => {
      const side = sideOf(room, personId);
      return side ? step(room, side, at) : NOT_FOUND;
    });

  async function deal(): Promise<Deal> {
    return { id: randomUUID(), characters: await cards.draw(), random };
  }

  /** If another change comes first, it applies what is due and plans the next look, so there is no second try. */
  async function doWork(work: Work<"room">): Promise<void> {
    const room = await store.load(work.id);
    if (!room) return;
    const alive = await aliveAmong(serversOf(room));
    const at = now();
    const settled = settle(room, at, (server) => alive.has(server));
    if (settled === "closed") await store.remove(room);
    else if (settled === room) await store.lookLater(room, nextDue(room, at));
    else await save(settled, at, finishedIn(room, settled, at));
  }

  return {
    /** Looks for what is due until `stop`, also of servers that have stopped. */
    run() {
      looking = lookForWork({ store, doWork, leaseMs: LEASE_MS, now, log, signal: stopping.signal });
    },

    async stop(): Promise<void> {
      stopping.abort();
      await looking;
    },

    /** Creates a room and returns its code. The person is still in their former place. */
    async create(personId: string, { nickname, ...settings }: NewRoom): Promise<string> {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const previous = await store.placeOf(personId);
        const at = now();
        const room = createRoom(newCode(), personId, nickname, settings, at);
        if (await store.create(room, personId, previous, planFor(room, at))) return room.code;
      }
      throw new Error("Every new code was taken, or this person kept entering other places");
    },

    /** Also for a person who is already there. The others are still in their former place. */
    async join(personId: string, code: string, nickname: Nickname | null): Promise<Reply> {
      const dealt = await deal();
      return change(code, (room, at) => join(room, personId, nickname, dealt, at), personId);
    },

    /** The code of the room where this person is. */
    async openRoomOf(personId: string): Promise<string | null> {
      const place = await store.placeOf(personId);
      const room = place?.type === "room" ? await store.load(place.id) : null;
      return room && sideOf(room, personId) ? room.code : null;
    },

    /**
     * Gives the place of a guest in their room to their account, if the account `isFree`: without a game or a
     * room of its own. If not, everything stays as it was. The connection of the guest still counts.
     */
    async handOver(from: string, to: string, isFree: () => Promise<boolean>): Promise<void> {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const place = await store.placeOf(from);
        const room = place?.type === "room" ? await store.load(place.id) : null;
        const side = room && sideOf(room, from);
        if (!side) return;
        // Before asking if they are free, so if they enter another place meanwhile, the store refuses this.
        const previous = await store.placeOf(to);
        if (!(await isFree())) return;
        const at = now();
        const settled = settle(room, at, () => true);
        if (settled === "closed") return;
        const next = handOver(settled, side, to);
        if (next === settled) return;
        // A game that ends now because of the time ended before they signed in.
        const entries = finishedIn(room, settled, at);
        const saved = { ...next, version: room.version + 1 };
        if (await store.handOver(saved, { ...planFor(next, at), entries }, { from, to, previous })) return deliver(entries);
      }
      throw new Error("Other changes always came first");
    },

    /** Everything that this person may see. Null if they aren't in such a room. */
    async messagesFor(personId: string, code: string): Promise<RoomMessages | null> {
      const room = await store.load(code);
      const side = room && sideOf(room, personId);
      if (!side) return null;
      const game = room.game && { ...room.game, characters: cards.withPictures(room.game.characters) };
      return messagesOf({ ...room, game }, side, now());
    },

    /** `connection` is `<server>/<socket>`. The former one of this person no longer counts. */
    watch: (personId: string, code: string, connection: string) =>
      changeOwn(personId, code, (room, side, at) => connect(room, side, connection, at)),

    /** Without the person, because they may have signed in after they connected, and then they are another one. */
    connectionClosed: (code: string, connection: string) =>
      change(code, (room, at) => disconnect(room, connection, at)),

    act: (personId: string, code: string, action: PlayerAction) =>
      changeOwn(personId, code, (room, side, at) => act(room, side, action, at)),

    start: (personId: string, code: string) => changeOwn(personId, code, start),

    /** While playing, it only gives up, and they are still in the room. */
    leave: (personId: string, code: string) => changeOwn(personId, code, leave),

    async rematch(personId: string, code: string): Promise<Reply> {
      const dealt = await deal();
      return changeOwn(personId, code, (room, side) => rematch(room, side, dealt));
    },
  };
}

export type Rooms = ReturnType<typeof createRooms>;
