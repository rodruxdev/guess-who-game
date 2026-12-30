import { joinRoomSchema, newGameSchema, newRoomSchema, type Reply, roomCodeSchema } from "@whox-that/core/protocol";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Games, Place } from "../games";
import { type Accounts, guestIn, type Person, type Players, type Visitor } from "../players";
import type { Totals } from "../records";
import type { Rooms } from "../rooms";
import { createAiGames } from "./aiGames";
import { sendError } from "./errors";
import { createFits, ENTERING, JOINING, type Limit, type Limits } from "./limits";
import { logFailure } from "./logs";
import type { Places } from "./places";

interface GamesOptions {
  readonly games: Games;
  readonly rooms: Rooms;
  readonly places: Places;
  readonly players: Players;
  /** The ways to sign in that this server has. */
  readonly signIn: Accounts["ways"];
  readonly totalsOf: (accountId: string) => Promise<Totals>;
  readonly limits: Limits;
  /** If Redis is almost full. Then nobody starts anything new, so the open games have room to go on. */
  readonly isFull: () => Promise<boolean>;
  /** So Redis never has an address, not even as a hash that can be found by trying. */
  readonly networksKey: Buffer;
  /** Its date decides when the AI games of a new day start. */
  readonly now: () => number;
}

/** The hosting receives the https connection, and tells it with this header. */
const isHttps = ({ protocol, headers }: FastifyRequest) =>
  protocol === "https" || headers["x-forwarded-proto"] === "https";

/** One header for each cookie. */
function setCookies(reply: FastifyReply, { setCookies }: Visitor): void {
  for (const setCookie of setCookies) reply.header("set-cookie", setCookie);
}

/** As the browser sends it back in `watch`. */
const toBrowser = ({ type, id }: Place) => (type === "game" ? { gameId: id } : { roomCode: id });

/** The games against the rival, and the rooms of friends. Each person is in one of them at most. */
export function addGames(app: FastifyInstance, options: GamesOptions) {
  const { games, rooms, places, players, signIn, totalsOf, limits, isFull, networksKey, now } = options;
  const { placeOf } = places;
  const fits = createFits(limits, networksKey);
  const aiGames = createAiGames({ limits, networksKey, now });

  /**
   * Who sends a request, if they still fit in these limits. Null if they have sent too many. Somebody new
   * is only in the limits of their network.
   */
  async function visitorIn(request: FastifyRequest, ...wanted: Limit[]): Promise<Visitor<Person> | null> {
    const visitor = await players.enter(request.headers.cookie, isHttps(request));
    return (await fits(visitor.isNew ? undefined : visitor.person.id, request.ip, ...wanted)) ? visitor : null;
  }

  /** What a friend sees. The name of an account is checked as a nickname, but it doesn't stop anybody. */
  async function nameFor({ account }: Person, nickname: string | null): Promise<string | null> {
    const name = nickname ?? account?.name ?? null;
    return name === nickname || (await rooms.canBeCalled(name)) ? name : null;
  }

  /** Null for a guest. Also when SQLite fails, because a person whom their cookie recognizes can still play. */
  async function totalsFor(account: Person["account"], request: FastifyRequest): Promise<Totals | null> {
    if (!account) return null;
    try {
      return await totalsOf(account.id);
    } catch (error) {
      logFailure(error as Error, request);
      return null;
    }
  }

  /** Only to inform, so it never fails. If nobody knows it, no game could start either. */
  async function aiGamesLeftFor(person: Person | null, request: FastifyRequest): Promise<number> {
    try {
      return (await games.whyNoAi()) ? 0 : await aiGames.left(person, request.ip);
    } catch (error) {
      logFailure(error as Error, request);
      return 0;
    }
  }

  /**
   * Where a person is. If their account is nowhere and this browser was playing as a guest, that goes to the
   * account now. It should have happened when they signed in, but Redis could have failed then.
   */
  async function whereIs({ id, account }: Person, request: FastifyRequest): Promise<Place | null> {
    const place = await placeOf(id);
    const guest = account && !place ? guestIn(request.headers.cookie) : null;
    if (!guest) return place;
    await places.handOver(guest.id, id).catch((error: Error) => logFailure(error, request));
    return placeOf(id);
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
    visitor: Visitor<Person>,
    open: (personId: string) => Promise<Place | "room_not_found" | "room_full" | "no_ai_games_left">,
  ) {
    const { person } = visitor;
    const former = await placeOf(person.id);
    const place = await open(person.id);
    if (typeof place === "string") return sendError(reply, place);
    if (former && former.id !== place.id) {
      // They are already in the new one, so this isn't an error for them. The former one ends by its time.
      await leave(person.id, former).catch((error: Error) => logFailure(error, request));
    }
    setCookies(reply, visitor);
    return reply.send(toBrowser(place));
  }

  app.get("/api/me", async (request, reply) => {
    const visitor = await players.recognize(request.headers.cookie, true);
    const account = visitor.person?.account ?? null;
    const place = visitor.person && (await whereIs(visitor.person, request));
    const totals = await totalsFor(account, request);
    const aiGamesLeft = await aiGamesLeftFor(visitor.person, request);
    setCookies(reply, visitor);
    return {
      type: account ? "account" : "guest",
      name: account?.name ?? null,
      aiGamesLeft,
      returnTo: place && toBrowser(place),
      signIn,
      totals,
    };
  });

  app.post("/api/games", async (request, reply) => {
    const { success, data } = newGameSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    if (await isFull()) return sendError(reply, "server_full");
    const visitor = await visitorIn(request, ENTERING);
    if (!visitor) return sendError(reply, "too_many_requests");
    const isAgainstAi = data.opponent === "ai";
    const refusal = isAgainstAi ? await games.whyNoAi() : null;
    if (refusal) return sendError(reply, refusal);
    return enter(request, reply, visitor, async (personId) => {
      // The last thing before the start, which gives it back if it fails.
      const countedIn = isAgainstAi ? await aiGames.take(visitor.person, request.ip) : [];
      if (!countedIn) return "no_ai_games_left";
      return { type: "game", id: await games.start(personId, { ...data, countedIn }) };
    });
  });

  app.post("/api/rooms", async (request, reply) => {
    const { success, data } = newRoomSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    if (await isFull()) return sendError(reply, "server_full");
    const visitor = await visitorIn(request, ENTERING);
    if (!visitor) return sendError(reply, "too_many_requests");
    if (!(await rooms.canBeCalled(data.nickname))) return sendError(reply, "offensive_nickname");
    const nickname = await nameFor(visitor.person, data.nickname);
    return enter(request, reply, visitor, async (personId) => ({
      type: "room",
      id: await rooms.create(personId, { ...data, nickname }),
    }));
  });

  app.post<{ Params: { code: string } }>("/api/rooms/:code/join", async (request, reply) => {
    const { success, data } = joinRoomSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    const { data: code } = roomCodeSchema.safeParse(request.params.code);
    if (!code) return sendError(reply, "room_not_found");
    const visitor = await visitorIn(request, JOINING, ENTERING);
    if (!visitor) return sendError(reply, "too_many_requests");
    if (!(await rooms.canBeCalled(data.nickname))) return sendError(reply, "offensive_nickname");
    const nickname = await nameFor(visitor.person, data.nickname);
    return enter(request, reply, visitor, async (personId) => {
      const joined = await rooms.join(personId, code, nickname);
      if (joined.ok) return { type: "room", id: code };
      return joined.error.code === "room_full" ? "room_full" : "room_not_found";
    });
  });
}
