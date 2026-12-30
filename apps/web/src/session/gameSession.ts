import type { Character, CharacterSetAdapter } from "@whox-that/core/characters";
import type { PlayerAction } from "@whox-that/core/game";
import type { newGameSchema, ToServer } from "@whox-that/core/protocol";
import type { Language } from "@whox-that/core/shared";
import type { z } from "zod";
import { type ConnectionOptions, createConnection, type SendReply, type SentName, type Watched } from "./connection";
import { createHomeCards } from "./homeCards";
import { createPublisher } from "./publisher";
import { type Answer, createRequests, type Fetch, type Me, type RequestFailure } from "./requests";
import type { ErrorReport } from "./types";

export type Opponent = z.input<typeof newGameSchema>["opponent"];

const NO_AI = ["no_ai_games_left", "ai_budget_spent", "not_available"] as const;
/** Why a new game can't have the AI. */
export type NoAi = (typeof NO_AI)[number];
const isNoAi = (code: RequestFailure): code is NoAi => NO_AI.some((reason) => reason === code);

/** The last request to enter a game. It is "no" again when the server gives the place. */
export type Entering =
  | { readonly status: "no" | "asking" }
  | { readonly status: "refused"; readonly code: Exclude<RequestFailure, NoAi> }
  /** The simple rival could play it. */
  | { readonly status: "withoutAi"; readonly code: NoAi };

/** Immutable: the same object until something changes. Without a `place`, the person is on the home screen. */
export interface SessionSnapshot extends Watched {
  /** Who the person is, and what they can go back to. Null until the server answers, each time that they go home. */
  readonly me: Answer<Me> | null;
  readonly entering: Entering;
  /** Only decoration. Empty until they are there. */
  readonly homeCards: readonly Character[];
}

export interface GameSessionOptions extends Pick<ConnectionOptions, "io"> {
  /** Only for the cards of the home screen. */
  readonly adapter: CharacterSetAdapter;
  /** Numbers in [0, 1). Default: Math.random. */
  readonly random?: () => number;
  /** Default: the one of the browser. */
  readonly fetch?: Fetch;
  /** Told about every failure that is ours, also those that the person doesn't notice. */
  readonly onError?: (report: ErrorReport) => void;
}

const NOT_ENTERING: Entering = { status: "no" };

/**
 * All that the screens know of the server. It decides nothing: it asks, and keeps the last that arrived.
 * Works with React as `useSyncExternalStore(session.subscribe, session.getSnapshot)`.
 */
export function createGameSession({ adapter, random = Math.random, fetch, io, onError }: GameSessionOptions) {
  const report = (failure: ErrorReport): void => {
    try {
      onError?.(failure);
    } catch {
      // The game matters more than the report, and there is nobody else to tell.
    }
  };
  const requests = createRequests(fetch);
  const connection = createConnection({ report, io });
  const homeCards = createHomeCards({
    adapter,
    random,
    report: (code) => report({ code }),
    onChange: () => publish(),
  });
  let me: SessionSnapshot["me"] = null;
  let entering = NOT_ENTERING;
  /** Another one when the person goes home or away. The answers to the requests of before no longer matter. */
  let visit = {};

  const { subscribe, getSnapshot, publish } = createPublisher(
    (): SessionSnapshot => ({ ...connection.getSnapshot(), me, entering, homeCards: homeCards.cards }),
  );
  connection.subscribe(publish);

  async function askMe(): Promise<void> {
    const current = visit;
    me = null;
    publish();
    const answer = await requests.getMe();
    if (visit !== current) return;
    me = answer;
    publish();
  }

  /** Never fails: it gives a code. What changed arrives in `game`, before the reply or after it. */
  async function send<Name extends SentName>(name: Name, data: Parameters<ToServer[Name]>[0]): Promise<SendReply> {
    const reply = await connection.send(name, data);
    if (reply.ok) return reply;
    const { code } = reply.error;
    if (code === "invalid_request" || code === "not_watching") report({ code });
    // Then `closed` says it too.
    if (code === "game_not_found") connection.watchAgain();
    return reply;
  }

  /** Only closes the connection. The game waits in the server, because this isn't the message `leave`. */
  function stop(): void {
    visit = {};
    me = null;
    entering = NOT_ENTERING;
    connection.stop();
  }

  return {
    /** For everything that changes in `getSnapshot`. Returns how to stop listening. */
    subscribe,
    getSnapshot,
    stop,

    /** Stops too, and asks who the person is and what they can go back to. */
    goHome(this: void): void {
      stop();
      void homeCards.draw();
      void askMe();
    },

    /** Starts a game, and an unfinished one ends as a loss. After the end of a game, the other side starts. */
    async newGame(this: void, opponent: Opponent, language: Language): Promise<void> {
      if (entering.status === "asking") return;
      const current = visit;
      entering = { status: "asking" };
      publish();
      const previousGameId = connection.getSnapshot().game?.id;
      const answer = await requests.newGame({ opponent, language, previousGameId });
      if (visit !== current) return;
      if (answer.ok) {
        entering = NOT_ENTERING;
        connection.watch(answer.value);
        return;
      }
      const { code } = answer;
      if (isNoAi(code)) {
        entering = { status: "withoutAi", code };
        // What `me` said before is no longer true.
        if (me?.ok) me = { ok: true, value: { ...me.value, aiGamesLeft: 0 } };
      } else entering = { status: "refused", code };
      publish();
      if (code === "invalid_request") report({ code });
      // The server may have started it anyway, and then the person can go back to it.
      if (code === "unreachable") void askMe();
    },

    /** Goes back to what `me` says. */
    resume(this: void): void {
      const returnTo = me?.ok ? me.value.returnTo : null;
      if (!returnTo) return;
      entering = NOT_ENTERING;
      connection.watch(returnTo);
    },

    /** For a rival that has stopped, and to take the game back from another browser. */
    watchAgain: connection.watchAgain,

    // These three never fail: they give a code.

    act: (action: PlayerAction): Promise<SendReply> => send("act", { action }),

    /** When the AI has stopped: asks it again, or goes on with the simple rival until the end. */
    chooseRival: (choice: "simple" | "tryAgain"): Promise<SendReply> => send("rivalChoice", { choice }),

    /** Tells us that an answer of the AI is wrong, also after the end. The game doesn't change. */
    reportAnswer: (messageId: string): Promise<SendReply> =>
      send("report", { messageId, reason: "wrong_answer" }),
  };
}

export type GameSession = ReturnType<typeof createGameSession>;
