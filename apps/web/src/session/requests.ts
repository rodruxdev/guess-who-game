import {
  errorBodySchema,
  gamePlaceSchema,
  HTTP_STATUS,
  type joinRoomSchema,
  linkSentSchema,
  meSchema,
  type newGameSchema,
  type newRoomSchema,
  roomCodeSchema,
  roomPlaceSchema,
  signedOutSchema,
  type signInByEmailSchema,
  signInReplySchema,
  type signInSchema,
} from "@whox-that/core/protocol";
import type { z } from "zod";

const TIME_LIMIT_MS = 10_000;
/** The server waits 10 seconds for an email server that doesn't answer, and then it says so. */
const EMAIL_LIMIT_MS = 15_000;

/**
 * `unreachable` is ours: nobody answers, it takes too long, or something else answers, such as the proxy while
 * the server is down. The server may have done it anyway, and then `returnTo` of `getMe` has the new place.
 */
export type RequestFailure = keyof typeof HTTP_STATUS | "unreachable";

export type Answer<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly code: RequestFailure };

/** The answer of `GET /api/me`. */
export type Me = z.infer<typeof meSchema>;

export type Fetch = (path: string, options: RequestInit) => Promise<Response>;

/** Everything that the browser asks with HTTP. No function here ever fails: it gives a code. */
export function createRequests(fetch: Fetch = globalThis.fetch) {
  /** With a body it is a POST. */
  async function request<Value>(
    schema: z.ZodType<Value>,
    path: string,
    body?: object,
    limitMs = TIME_LIMIT_MS,
  ): Promise<Answer<Value>> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), limitMs);
    try {
      const response = await fetch(path, {
        signal: abort.signal,
        ...(body && {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
      // The time limit is also for this, because the body can stop in the middle.
      const answer: unknown = await response.json();
      const right = schema.safeParse(answer);
      if (right.success) return { ok: true, value: right.data };
      const refused = errorBodySchema.safeParse(answer);
      if (refused.success) return { ok: false, code: refused.data.error.code };
    } catch {
      // The text of the error isn't used, because it could have a private address.
    } finally {
      clearTimeout(timer);
    }
    return { ok: false, code: "unreachable" };
  }

  return {
    /** Who the person is, and the game or the room to go back to. */
    getMe: () => request(meSchema, "/api/me"),

    /** Ends the former game or room of this person, as `newRoom` and `joinRoom` do. */
    newGame: (game: z.input<typeof newGameSchema>) => request(gamePlaceSchema, "/api/games", game),

    newRoom: (room: z.input<typeof newRoomSchema>) => request(roomPlaceSchema, "/api/rooms", room),

    /** With the code as the person typed it. One that no room can have isn't sent. */
    async joinRoom(typed: string, person: z.input<typeof joinRoomSchema>): Promise<Answer<{ roomCode: string }>> {
      const { data: code } = roomCodeSchema.safeParse(typed);
      if (!code) return { ok: false, code: "room_not_found" };
      return request(roomPlaceSchema, `/api/rooms/${code}/join`, person);
    },

    /** Sends an email with a link that signs in whoever opens it. */
    askForLink: (link: z.input<typeof signInByEmailSchema>) =>
      request(linkSentSchema, "/api/auth/sign-in/magic-link", link, EMAIL_LIMIT_MS),

    /** Gives the address of Google or GitHub, where the browser has to go. */
    signInWith: (way: z.input<typeof signInSchema>) => request(signInReplySchema, "/api/auth/sign-in/social", way),

    signOut: () => request(signedOutSchema, "/api/auth/sign-out", {}),

    deleteAccount: () => request(signedOutSchema, "/api/auth/delete-user", {}),
  };
}

export type Requests = ReturnType<typeof createRequests>;
