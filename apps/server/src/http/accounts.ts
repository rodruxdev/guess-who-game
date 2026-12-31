import { signInByEmailSchema, signInSchema } from "@whox-that/core/protocol";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Accounts, Players } from "../players";
import { goBackWithError, sendError } from "./errors";
import { createFits, createFitsInbox, LINKS, type Limits, TRIPS } from "./limits";
import { logFailure } from "./logs";

interface AccountsOptions {
  readonly accounts: Pick<Accounts, "handle">;
  readonly players: Players;
  readonly limits: Limits;
  readonly networksKey: Buffer;
}

/* Better Auth has more requests, but nobody needs the others. */

/** The browser opens these as a page. */
const PAGES = ["GET callback/google", "GET callback/github", "GET magic-link/verify"];
const WITHOUT_LIMIT = ["POST sign-out", "POST delete-user"];

/** `Accounts` answers these requests. Here they are checked, limited, and get the errors of the protocol. */
export function addAccounts(app: FastifyInstance, { accounts, players, limits, networksKey }: AccountsOptions) {
  const fits = createFits(limits, networksKey);
  const fitsInbox = createFitsInbox(limits, networksKey);

  async function answer(request: FastifyRequest, reply: FastifyReply, body: object = {}) {
    const { method, url, headers, log } = request;
    const { cookie, origin, "accept-language": language } = headers;
    const response = await accounts.handle({
      method,
      url,
      headers: { ...(cookie && { cookie }), ...(origin && { origin }), ...(language && { "accept-language": language }) },
      body,
    });
    for (const setCookie of response.headers.getSetCookie()) reply.header("set-cookie", setCookie);
    const location = response.headers.get("location");
    if (response.status >= 400) {
      // Such as "INVALID_ORIGIN" when PUBLIC_URL isn't right. Its text could repeat what the browser sent.
      const { code } = (await response.json().catch(() => ({}))) as { code?: unknown };
      log.info({ reason: /^\w{1,50}$/.test(String(code)) ? code : "unknown" }, "A request of an account was refused");
      return request.method === "GET" ? goBackWithError(reply, "invalid_request") : sendError(reply, "invalid_request");
    }
    if (response.status >= 300 && location) return reply.redirect(location, response.status);
    return reply.send(await response.json());
  }

  /** Counts one more request of this person. False if there are too many. */
  async function isAllowed({ headers, ip }: FastifyRequest, limit: typeof LINKS): Promise<boolean> {
    const { person } = await players.recognize(headers.cookie, false);
    return fits(person?.id, ip, limit);
  }

  // The logs have this route for all of them, because the real address may have the token of a link.
  app.route<{ Params: { "*": string } }>({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    async handler(request, reply) {
      const name = `${request.method} ${request.params["*"]}`;
      reply.header("cache-control", "no-store");
      if (WITHOUT_LIMIT.includes(name)) return answer(request, reply);
      if (PAGES.includes(name)) {
        return answer(request, reply).catch((error: Error) => {
          logFailure(error, request);
          return goBackWithError(reply, "server_error");
        });
      }

      if (name === "POST sign-in/social") {
        const { success, data } = signInSchema.safeParse(request.body);
        if (!success) return sendError(reply, "invalid_request");
        if (!(await isAllowed(request, TRIPS))) return sendError(reply, "too_many_requests");
        return answer(request, reply, { ...data, errorCallbackURL: data.callbackURL });
      }
      if (name === "POST sign-in/magic-link") {
        const { success, data } = signInByEmailSchema.safeParse(request.body);
        if (!success) return sendError(reply, "invalid_request");
        if (!(await isAllowed(request, LINKS)) || !(await fitsInbox(data.email))) {
          return sendError(reply, "too_many_requests");
        }
        return answer(request, reply, { ...data, errorCallbackURL: data.callbackURL });
      }
      return sendError(reply, "invalid_request", 404);
    },
  });
}
