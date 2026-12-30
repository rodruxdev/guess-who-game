import { joinRoomSchema, newGameSchema, newRoomSchema, type Reply, roomCodeSchema } from "@whox-that/core/protocol";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Games, Place } from "../games";
import type { Players } from "../players";
import type { Rooms } from "../rooms";
import { sendError } from "./errors";
import { logFailure } from "./logs";

interface GamesOptions {
  readonly games: Games;
  readonly rooms: Rooms;
  readonly players: Players;
}

/** The hosting receives the https connection, and tells it with this header. */
const isHttps = ({ protocol, headers }: FastifyRequest) =>
  protocol === "https" || headers["x-forwarded-proto"] === "https";

/** As the browser sends it back in `watch`. */
const toBrowser = ({ type, id }: Place) => (type === "game" ? { gameId: id } : { roomCode: id });

/** The games against the rival, and the rooms of friends. Each person is in one of them at most. */
export function addGames(app: FastifyInstance, { games, rooms, players }: GamesOptions) {
  /** The unfinished game or the open room of a person. */
  async function placeOf(personId: string): Promise<Place | null> {
    const gameId = await games.unfinishedGameOf(personId);
    if (gameId !== null) return { type: "game", id: gameId };
    const code = await rooms.openRoomOf(personId);
    return code === null ? null : { type: "room", id: code };
  }

  async function leave(personId: string, { type, id }: Place): Promise<void> {
    if (type === "game") {
      await games.leave(personId, id);
      return;
    }
    let reply: Reply;
    // While playing, the first time only gives up. Who is already out gets an error.
    do reply = await rooms.leave(personId, id);
    while (reply.ok);
  }

  /**
   * Answers with the place that `open` gives, or with its error, and remembers the person. They leave the
   * former place at the end, because without a new one they stay there.
   */
  async function enter(
    request: FastifyRequest,
    reply: FastifyReply,
    open: (personId: string) => Promise<Place | "room_not_found" | "room_full">,
  ) {
    const { person, setCookie } = players.enter(request.headers.cookie, isHttps(request));
    const former = await placeOf(person.id);
    const place = await open(person.id);
    if (typeof place === "string") return sendError(reply, place);
    if (former && former.id !== place.id) {
      // They are already in the new one, so this isn't an error for them. The former one ends by its time.
      await leave(person.id, former).catch((error: Error) => logFailure(error, request));
    }
    return reply.header("set-cookie", setCookie).send(toBrowser(place));
  }

  app.get("/api/me", async ({ headers }) => {
    const person = players.recognize(headers.cookie);
    const place = person && (await placeOf(person.id));
    // There are no accounts and no AI yet, so nothing counts its games.
    return { type: "guest", name: null, aiGamesLeft: 1, returnTo: place && toBrowser(place) };
  });

  app.post("/api/games", async (request, reply) => {
    const { success, data } = newGameSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    if (data.opponent === "ai") return sendError(reply, "not_available");
    return enter(request, reply, async (personId) => ({ type: "game", id: await games.start(personId, data) }));
  });

  app.post("/api/rooms", async (request, reply) => {
    const { success, data } = newRoomSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    return enter(request, reply, async (personId) => ({ type: "room", id: await rooms.create(personId, data) }));
  });

  app.post<{ Params: { code: string } }>("/api/rooms/:code/join", async (request, reply) => {
    const { success, data } = joinRoomSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    const { data: code } = roomCodeSchema.safeParse(request.params.code);
    if (!code) return sendError(reply, "room_not_found");
    return enter(request, reply, async (personId) => {
      const joined = await rooms.join(personId, code, data.nickname);
      if (joined.ok) return { type: "room", id: code };
      return joined.error.code === "room_full" ? "room_full" : "room_not_found";
    });
  });
}
