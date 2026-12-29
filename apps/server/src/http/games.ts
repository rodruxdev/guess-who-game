import { newGameSchema } from "@whox-that/core/protocol";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Games } from "../games";
import type { Players } from "../players";
import { sendError } from "./errors";

/** The hosting receives the https connection, and tells it with this header. */
const isHttps = ({ protocol, headers }: FastifyRequest) =>
  protocol === "https" || headers["x-forwarded-proto"] === "https";

export function addGames(app: FastifyInstance, { games, players }: { games: Games; players: Players }) {
  app.get("/api/me", async ({ headers }) => {
    const person = players.recognize(headers.cookie);
    const gameId = person && (await games.unfinishedGameOf(person.id));
    // There are no accounts and no AI yet, so nothing counts its games.
    return { type: "guest", name: null, aiGamesLeft: 1, returnTo: gameId === null ? null : { gameId } };
  });

  app.post("/api/games", async (request, reply) => {
    const { success, data } = newGameSchema.safeParse(request.body);
    if (!success) return sendError(reply, "invalid_request");
    if (data.opponent === "ai") return sendError(reply, "not_available");
    const { person, setCookie } = players.enter(request.headers.cookie, isHttps(request));
    const gameId = await games.start(person.id, data);
    return reply.header("set-cookie", setCookie).send({ gameId });
  });
}
