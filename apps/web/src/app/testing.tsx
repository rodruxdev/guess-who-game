import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { namesFor } from "@whox-that/core/characters";
import { createGame, type GameState, summarize, viewFor } from "@whox-that/core/game";
import type { ChatMessage, GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { CAST, play, startedWith } from "@whox-that/core/rival/testing";
import type { Language, Nickname } from "@whox-that/core/shared";
import { createI18n } from "../i18n";
import { createGameSession } from "../session";
import { adapterFor, FakeHttp, FakeSocket, gameMessage, guest, roomMessage } from "../session/testing";
import { GameApp } from "./GameApp";

export const MINE = CAST[0]!;
/** The character of the rival. */
export const HIDDEN = CAST[1]!;
export const GAME = { gameId: "game-1" };
export const ROOM = { roomCode: "AB2XYZ" };

/** A new game, where the rival has already chosen. */
export const choosing = () =>
  play(
    createGame({ characters: CAST.map(({ id }) => id), names: namesFor(CAST), mode: "ai", aiSide: "rival" }, () => 0),
    ["rival", { type: "choose", character: HIDDEN.id }],
  );
/** A game that has started, with the first turn of this side. */
export const started = (first: "player" | "rival" = "player") =>
  startedWith(first, { player: MINE.id, rival: HIDDEN.id });

type Settings = Partial<Pick<RoomMessage["settings"], "timerMinutes" | "callMode">>;
/** With a friend. Nobody has chosen yet. */
export const friendGame = (settings: Settings = {}) =>
  createGame({ characters: CAST.map(({ id }) => id), names: namesFor(CAST), mode: "human", ...settings }, () => 0);
/** The same, with both characters. */
export const bothChose = (settings?: Settings) =>
  play(
    friendGame(settings),
    ["player", { type: "choose", character: MINE.id }],
    ["rival", { type: "choose", character: HIDDEN.id }],
  );
/** The same, already started. The person has the first turn. */
export const friendStarted = (settings?: Settings) => play(bothChose(settings), ["player", { type: "start" }]);

/** One of the two people of a room. */
export const person = (name: Nickname | null, changes: Partial<RoomMessage["player"]> = {}) => ({
  name,
  connected: true,
  hasChosen: false,
  wantsRematch: false,
  ...changes,
});
export const ANA = person("koala");
/** The person is the admin, and alone. */
export const WAITING = { state: "waiting", gameId: null, rival: null } as const satisfies Partial<RoomMessage>;

export const refused = (code: string, rejection?: object) => ({ ok: false, error: { code, ...rejection } });
export const rejected = (code: string, characters?: string[]) =>
  refused("rejected", { rejection: { code, ...(characters && { characters }) } });

export const said = (role: "player" | "rival", text: string): ChatMessage => ({
  id: `${role}: ${text}`,
  role,
  text,
  status: "sent",
});

/** The test is the server. When these end, the page has already drawn what they did. */
function createServer() {
  const http = new FakeHttp();
  const socket = new FakeSocket();
  let version = 0;
  const done = (work: () => void) =>
    act(async () => {
      work();
      await new Promise((resolve) => setTimeout(resolve));
    });

  return {
    http,
    socket,

    /** To the last HTTP request. */
    answer: (body: unknown, status?: number) => done(() => http.answer(body, status)),
    fail: () => done(() => http.sent.at(-1)!.fail()),

    open: () => done(() => socket.open()),
    lose: () => done(() => socket.lose()),
    close: (reason: string) => done(() => socket.receive("closed", { reason })),

    /** The next message about the game. */
    show(state: GameState, { mismatches = [], ...changes }: Partial<GameMessage> & { mismatches?: number[] } = {}) {
      const view = viewFor(state, "player");
      const game = gameMessage({
        version: ++version,
        view,
        rivalTyping: view.toAct === "rival",
        summary: summarize(state, mismatches),
        ...changes,
      });
      return done(() => socket.receive("game", game));
    },

    /** The next message about the room, and then the one about its game, if there is one. */
    async showRoom(changes: Partial<RoomMessage>, state?: GameState, game: Partial<GameMessage> = {}) {
      const room = roomMessage({ version: ++version, ...changes });
      await done(() => socket.receive("room", room));
      if (!state) return;
      const rival = { type: "person", name: room.rival?.name ?? null } as const;
      version--;
      await this.show(state, { id: room.gameId!, sentAt: room.sentAt, language: null, rival, rivalTyping: false, ...game });
    },

    /** To the last message of the page. */
    reply: (reply: object = { ok: true }) => done(() => socket.reply(reply)),

    /** What the page has asked for with HTTP. */
    asked: () => http.sent.map(({ path, body }) => (body ? [path, body] : path)),
    /** The names of all the messages of the page. */
    names: () => socket.sent.map(({ name }) => name),
    /** What the person has done in the game. */
    actions: () =>
      socket.sent.flatMap(({ name, data }) => (name === "act" ? [(data as { action: unknown }).action] : [])),
  };
}

/** Without motion, or each new game would need the time of the cards that fall. */
export function stubScreen(small: boolean, { hasMotion = false } = {}): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") ? !hasMotion : small,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** So the board uses its version without WebGL. jsdom would only print a warning. */
const hideWebGL = () => vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

interface Options {
  small?: boolean;
  language?: Language;
  /** Null to leave the first request without an answer. */
  me?: ReturnType<typeof guest> | null;
}

/** On the home screen. */
export async function openApp({ small = false, language = "en", me = guest() }: Options = {}) {
  stubScreen(small);
  hideWebGL();
  const server = createServer();
  const session = createGameSession({
    adapter: adapterFor(),
    random: () => 0,
    fetch: server.http.fetch,
    io: () => server.socket,
  });
  const user = userEvent.setup();
  const i18n = createI18n(language);
  const view = render(<GameApp session={session} i18n={i18n} />);
  if (me) await server.answer(me);
  return { ...view, server, user, i18n };
}

/** In a game that has already started. */
export async function openGame(
  state: GameState = started(),
  { small, language, ...changes }: Pick<Options, "small"> & Partial<GameMessage> = {},
) {
  const app = await openApp({ small, me: guest(GAME) });
  await app.user.click(button("Continue game"));
  await app.server.open();
  await app.server.show(state, { ...(language && { language }), ...changes });
  await app.server.reply();
  return app;
}

/** Back in a room, as it is now. */
export async function openRoom(
  room: Partial<RoomMessage> = {},
  state?: GameState,
  { game, ...options }: Omit<Options, "me"> & { game?: Partial<GameMessage> } = {},
) {
  const app = await openApp({ ...options, me: guest(ROOM) });
  await app.user.click(screen.getByRole("button", { name: /^(Go back to the room|Volver a la sala|Voltar para a sala)$/ }));
  await app.server.open();
  await app.server.showRoom(room, state, game);
  await app.server.reply();
  return app;
}

export const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** It does nothing, but it can have the focus. */
export const isBlocked = (element: HTMLElement) => element.getAttribute("aria-disabled") === "true";
export const card = async (name: string) =>
  within(await screen.findByRole("group", { name: "Your cards" })).getByRole("button", {
    name: new RegExp(`^${name}, `),
  });
export const positionOf = (state: GameState, id: string) => state.sides.player.positions.indexOf(id);

export async function send(user: ReturnType<typeof userEvent.setup>, field: string, text: string) {
  await user.type(await screen.findByRole("textbox", { name: field }), `${text}{Enter}`);
}

/** Every character but the two of the game. */
export const others = CAST.slice(2);
