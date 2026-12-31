import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { type GameMessage, replySchema, type RoomMessage, toBrowserSchemas } from "@whox-that/core/protocol";
import { io, type Socket } from "socket.io-client";
import { afterEach } from "vitest";
import { newGames } from "../games/testing";
import { createPlayers, enterAsGuest } from "../players";
import { MemoryRoomStore, newRooms } from "../rooms/testing";
import type { Announcements, Listener } from "./announcements";
import { createSockets } from "./index";
import type { SocketsOptions } from "./sockets";

export const OK = { ok: true };
export const refused = (code: string) => ({ ok: false, error: { code } });
export const NOT_WATCHING = refused("not_watching");

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

/** What Redis is for the servers that share it. Its clock moves with each connection. */
export function newRedis(tick = 1) {
  let time = 0;
  const hearing = new Set<Listener>();
  const say = (tell: (listener: Listener) => void) => [...hearing].forEach(tell);
  return {
    say,
    /** For one server, which can stop hearing the others for a while. */
    link() {
      let own!: Listener;
      const announcements: Announcements = {
        now: () => Promise.resolve((time += tick)),
        connected: (arrival) => Promise.resolve(say(({ connected }) => connected(arrival))),
        listen(listener) {
          own = listener;
          hearing.add(own);
        },
      };
      return {
        announcements,
        lose: () => hearing.delete(own),
        comeBack() {
          hearing.add(own);
          own.isBack();
        },
      };
    },
  };
}
type FakeRedis = ReturnType<typeof newRedis>;

/** Rooms that tell every server each change, as Redis does. */
export function announcedRooms({ say }: FakeRedis, options: Parameters<typeof newRooms>[0] = {}) {
  const store = new MemoryRoomStore();
  const { save, handOver, remove } = store;
  store.save = async (room, ...others) => {
    const isSaved = await save(room, ...others);
    if (isSaved) say(({ changed }) => changed({ type: "room", id: room.code }));
    return isSaved;
  };
  store.handOver = async (room, ...others) => {
    const isSaved = await handOver(room, ...others);
    if (isSaved) say(({ changed }) => changed({ type: "room", id: room.code }));
    return isSaved;
  };
  store.remove = async (room) => {
    const isRemoved = await remove(room);
    if (isRemoved) say(({ closed }) => closed({ type: "room", id: room.code }));
    return isRemoved;
  };
  return { store, rooms: newRooms({ ...options, store }).rooms };
}

let servers = 0;

export async function newServer({
  redis = newRedis(),
  games = newGames().games,
  rooms = newRooms().rooms,
  now = Date.now,
  players = createPlayers(null, false),
  proxies = 0,
  measure,
}: Partial<Pick<SocketsOptions, "games" | "rooms" | "now" | "players" | "proxies" | "measure">> & { redis?: FakeRedis } = {}) {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const link = redis.link();
  const logs: object[] = [];
  const log = {
    error: (details: object) => void logs.push(details),
    warn: (message: string) => void logs.push({ message }),
  };
  const serverId = `server-${++servers}`;
  const { announcements } = link;
  const sockets = createSockets({ server, serverId, games, rooms, players, proxies, announcements, now, log, measure });
  ends.push(() => server.close(), () => sockets.close());
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { ...link, logs, address, serverId, count: sockets.count, stop: () => sockets.close() };
}

export function newPerson() {
  const { person, setCookie } = enterAsGuest(undefined, false);
  return { id: person.id, cookie: setCookie.split(";", 1)[0]! };
}

/** A browser that keeps what arrives, only if it is a message of the protocol. */
export async function connect({ address }: { address: string }, { cookie }: { cookie: string }) {
  const socket: Socket = io(address, { transports: ["websocket"], forceNew: true, extraHeaders: { cookie } });
  ends.push(() => socket.disconnect());
  const games: GameMessage[] = [];
  const rooms: RoomMessage[] = [];
  const closed: object[] = [];
  socket.on("game", (message) => void games.push(toBrowserSchemas.game.parse(message)));
  socket.on("room", (message) => void rooms.push(toBrowserSchemas.room.parse(message)));
  socket.on("closed", (message) => void closed.push(toBrowserSchemas.closed.parse(message)));
  await new Promise<void>((resolve) => socket.once("connect", resolve));
  const send = async (name: string, data: object = {}) => replySchema.parse(await socket.emitWithAck(name, data));
  return { socket, games, rooms, closed, send };
}
export type Browser = Awaited<ReturnType<typeof connect>>;
