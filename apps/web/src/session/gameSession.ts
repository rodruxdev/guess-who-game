import type { Character, CharacterSetAdapter } from "@whox-that/core/characters";
import type { PlayerAction } from "@whox-that/core/game";
import type { newGameSchema, signInSchema, ToServer } from "@whox-that/core/protocol";
import type { Language, Nickname } from "@whox-that/core/shared";
import type { z } from "zod";
import { createCardMoves } from "./cardMoves";
import {
  type ConnectionOptions,
  createConnection,
  type Place,
  type SendReply,
  type SentName,
  type Watched,
} from "./connection";
import { createHomeCards } from "./homeCards";
import { createPublisher } from "./publisher";
import { type Answer, createRequests, type Fetch, type Me, type RequestFailure, type Requests } from "./requests";
import type { ErrorReport } from "./types";

export type Opponent = z.input<typeof newGameSchema>["opponent"];
/** The settings of a friend room, and the nickname of who creates it. */
export type NewRoom = Parameters<Requests["newRoom"]>[0];

/** A site where the person can sign in. */
export type Provider = z.input<typeof signInSchema>["provider"];

const NO_AI = ["no_ai_games_left", "ai_budget_spent", "not_available"] as const;
/** Why a new game can't have the AI. */
export type NoAi = (typeof NO_AI)[number];
const isNoAi = (code: RequestFailure): code is NoAi => NO_AI.some((reason) => reason === code);

/** The last request to enter a game or a room. It is "no" again when the server gives the place. */
export type Entering =
  | { readonly status: "no" | "asking" }
  | { readonly status: "refused"; readonly code: Exclude<RequestFailure, NoAi> }
  /** The simple rival could play it. */
  | { readonly status: "withoutAi"; readonly code: NoAi };

/**
 * Immutable: the same object until something changes. Without a `place`, the person is on the home screen. In `game`,
 * the cards that the person has just moved are already as they want them.
 */
export interface SessionSnapshot extends Watched {
  /** The positions of the cards that went back, because the server refused them. Empty when the person moves another. */
  readonly cardsBack: readonly number[];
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
 * All that the screens know of the server. It decides nothing: it asks, and keeps the last that arrived. Only a card
 * that the person moves doesn't wait for the server.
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
  const cardMoves = createCardMoves();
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

  const { subscribe, getSnapshot, publish } = createPublisher((): SessionSnapshot => {
    const watched = connection.getSnapshot();
    const game = cardMoves.layOver(watched.game);
    return { ...watched, game, cardsBack: cardMoves.back, me, entering, homeCards: homeCards.cards };
  });
  connection.subscribe(() => {
    cardMoves.follow(connection.getSnapshot());
    publish();
  });
  const canSend = () => connection.getSnapshot().connection === "connected";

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
    if (code === "game_not_found" || code === "room_not_found") connection.watchAgain();
    return reply;
  }

  /** Shows the card at once, and puts it back if the server refuses it. */
  async function moveCard(action: Extract<PlayerAction, { type: "setCard" }>): Promise<SendReply> {
    const settle = cardMoves.add(action);
    publish();
    const reply = await send("act", { action });
    settle(reply);
    if (!reply.ok) publish();
    return reply;
  }

  /** Only closes the connection. The game waits in the server, because this isn't the message `leave`. */
  function stop(): void {
    visit = {};
    me = null;
    entering = NOT_ENTERING;
    connection.stop();
  }

  /** Stops too, and asks who the person is and what they can go back to. */
  function goHome(): void {
    stop();
    void homeCards.draw();
    void askMe();
  }

  /** For the requests that the server only refuses because of a mistake of ours. */
  async function sayMistakes<Value>(ask: Promise<Answer<Value>>): Promise<Answer<Value>> {
    const answer = await ask;
    if (!answer.ok && answer.code === "invalid_request") report({ code: answer.code });
    return answer;
  }

  /** The connection is still the one of the account. So it closes, wherever the person is now. */
  async function endAccount(ask: ReturnType<Requests["signOut"]>) {
    const answer = await sayMistakes(ask);
    if (answer.ok) goHome();
    return answer;
  }

  /** Asks for a new place and goes there. False if it couldn't, and `entering` says why. The former place stays. */
  async function enter(ask: () => Promise<Answer<Place>>): Promise<boolean> {
    if (entering.status === "asking") return false;
    const current = visit;
    entering = { status: "asking" };
    publish();
    const answer = await ask();
    if (visit !== current) return false;
    if (answer.ok) {
      entering = NOT_ENTERING;
      connection.watch(answer.value);
      return true;
    }
    const { code } = answer;
    if (isNoAi(code)) {
      entering = { status: "withoutAi", code };
      // What `me` said before is no longer true.
      if (me?.ok) me = { ok: true, value: { ...me.value, aiGamesLeft: 0 } };
    } else entering = { status: "refused", code };
    publish();
    if (code === "invalid_request") report({ code });
    // The server may have done it anyway, and then the person can go back to it.
    if (code === "unreachable") void askMe();
    return false;
  }

  return {
    /** For everything that changes in `getSnapshot`. Returns how to stop listening. */
    subscribe,
    getSnapshot,
    stop,
    goHome,

    /** Starts a game, and an unfinished one ends as a draw. After the end of a game, the other side starts. */
    newGame(this: void, opponent: Opponent, language: Language): Promise<boolean> {
      const previousGameId = connection.getSnapshot().game?.id;
      return enter(() => requests.newGame({ opponent, language, previousGameId }));
    },

    // These two end the former game or room of this person.

    newRoom: (room: NewRoom): Promise<boolean> => enter(() => requests.newRoom(room)),

    /** With the code as the person typed it. */
    joinRoom: (code: string, nickname: Nickname | null): Promise<boolean> =>
      enter(() => requests.joinRoom(code, { nickname })),

    /** Goes back to what `me` says. */
    resume(this: void): void {
      const returnTo = me?.ok ? me.value.returnTo : null;
      if (!returnTo) return;
      entering = NOT_ENTERING;
      connection.watch(returnTo);
    },

    /** For a rival that has stopped, and to take the game back from another browser. */
    watchAgain: connection.watchAgain,

    /** What time it is in the server, for its deadlines. Null before anything has arrived. */
    serverNow: connection.serverNow,

    // The next ones never fail: they give a code.

    /** Sends a link to this email. Whoever opens it is signed in there, and comes back to `callbackURL`. */
    askForLink: (email: string, language: Language, callbackURL: string) =>
      sayMistakes(requests.askForLink({ email, callbackURL, metadata: { language } })),

    /** Gives the address where the browser has to go. It comes back to `callbackURL`. */
    signInWith: (provider: Provider, callbackURL: string) => sayMistakes(requests.signInWith({ provider, callbackURL })),

    /** What the person was playing stays in the account, and they go home as a guest. */
    signOut: () => endAccount(requests.signOut()),

    /** The same, without the account. */
    deleteAccount: () => endAccount(requests.deleteAccount()),

    act: (action: PlayerAction): Promise<SendReply> =>
      action.type === "setCard" && canSend() ? moveCard(action) : send("act", { action }),

    /** When the AI has stopped: asks it again, or goes on with the simple rival until the end. */
    chooseRival: (choice: "simple" | "tryAgain"): Promise<SendReply> => send("rivalChoice", { choice }),

    /** Tells us that an answer of the AI is wrong, also after the end. The game doesn't change. */
    reportAnswer: (messageId: string): Promise<SendReply> =>
      send("report", { messageId, reason: "wrong_answer" }),

    // Only in a room.

    /** The admin starts the game, when both have chosen. */
    start: (): Promise<SendReply> => send("start", {}),

    /** After the end. There is another game when both want it. */
    rematch: (): Promise<SendReply> => send("rematch", {}),

    /**
     * Leaves the room and goes home. While playing it would only give up, so then use `act`. If nothing can be sent,
     * it goes home anyway, and `me` says that the person can go back to the room.
     */
    async leaveRoom(this: void): Promise<SendReply> {
      const current = visit;
      const reply: SendReply = canSend() ? await send("leave", {}) : { ok: true };
      if (visit === current && (reply.ok || reply.error.code === "room_not_found")) goHome();
      return reply;
    },
  };
}

export type GameSession = ReturnType<typeof createGameSession>;
