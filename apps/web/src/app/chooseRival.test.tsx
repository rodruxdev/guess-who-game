import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { play } from "@whox-that/core/rival/testing";
import { account, guest } from "../session/testing";
import { rememberAboutAi } from "./aboutAi";
import { button, GAME, HIDDEN, isBlocked, openApp, openGame, started } from "./testing";

beforeEach(rememberAboutAi);
afterEach(() => vi.unstubAllGlobals());

const AI = "Play against the AI";
const SIMPLE = "Play against the simple rival";
const withAiGames = (aiGamesLeft: number, returnTo: typeof GAME | null = null) => ({ ...guest(returnTo), aiGamesLeft });
const isMain = (name: string) => button(name).classList.contains("bg-orange");
const noAi = () => screen.queryByRole("dialog", { name: "Play against the simple rival?" });
const NO_GAMES = "You have no more games against the AI for now. The simple rival has no limit.";
/** Each reason of the server, with its status. */
const REASONS = [
  ["no_ai_games_left", 429, NO_GAMES],
  ["ai_budget_spent", 503, "The AI is resting until tomorrow. The simple rival still plays."],
  ["not_available", 409, "The AI isn't available now."],
] as const;

describe("the two rivals of the home screen", () => {
  it.each([
    [0, SIMPLE, "You have no games left for now."],
    [1, AI, "You have 1 game left."],
    [3, AI, "You have 3 games left."],
  ])("with %i games against the AI, the main one is %s", async (left, main, note) => {
    const { user, server } = await openApp({ me: withAiGames(left) });
    expect(button(AI)).toHaveAccessibleDescription(note);
    expect([AI, SIMPLE].filter(isMain)).toEqual([main]);
    await user.click(button(AI));
    expect(server.asked().at(-1)).toEqual(["/api/games", { opponent: "ai", language: "en" }]);
    expect(button(AI)).toHaveFocus();
    for (const name of [AI, SIMPLE]) {
      expect(isBlocked(button(name))).toBe(true);
      expect(button(name)).toHaveAccessibleDescription("Getting the cards ready…");
    }
  });

  it.each([
    ["es", "Jugar contra la IA", ["Por ahora no te quedan partidas.", "Te queda 1 partida.", "Te quedan 3 partidas."]],
    ["pt", "Jogar contra a IA", ["Por enquanto, você não tem mais jogos.", "Você ainda tem 1 jogo.", "Você ainda tem 3 jogos."]],
  ] as const)("say how many games are left in %s", async (language, name, [none, one, three]) => {
    for (const [left, note] of [[0, none], [1, one], [3, three]] as const) {
      const { unmount } = await openApp({ language, me: withAiGames(left) });
      expect(button(name)).toHaveAccessibleDescription(note);
      unmount();
    }
  });

  it("come after the unfinished game, and each one asks before losing it", async () => {
    const { user, server } = await openApp({ me: withAiGames(3, GAME) });
    expect(["Continue game", AI, SIMPLE].filter(isMain)).toEqual(["Continue game"]);
    for (const [name, opponent] of [[SIMPLE, "simple"], [AI, "ai"]] as const) {
      await user.click(button(name));
      expect(server.asked()).toHaveLength(opponent === "simple" ? 1 : 2);
      await user.click(button("Start another one"));
      expect(server.asked().at(-1)).toEqual(["/api/games", { opponent, language: "en" }]);
      await server.answer({ error: { code: "server_full" } }, 503);
    }
  });
});

describe("no AI today", () => {
  it.each(REASONS)("says why, and offers the simple rival: %s", async (code, status, text) => {
    const { user, server } = await openApp({ me: withAiGames(3) });
    await user.click(button(AI));
    await server.answer({ error: { code } }, status);
    expect(noAi()).toHaveTextContent(text);
    expect(noAi()).not.toHaveTextContent("Sign in");
    expect(screen.getByRole("alert", { hidden: true })).toBeEmptyDOMElement();
    await user.click(within(noAi()!).getByRole("button", { name: SIMPLE }));
    expect(server.asked().at(-1)).toEqual(["/api/games", { opponent: "simple", language: "en" }]);
    expect(noAi()).toBeNull();
    expect(button(AI)).toHaveFocus();
  });

  it("can be closed, and then no games are left, until the next try", async () => {
    const { user, server } = await openApp({ me: withAiGames(1) });
    await user.click(button(AI));
    await server.answer({ error: { code: "no_ai_games_left" } }, 429);
    await user.click(button("Cancel"));
    expect(noAi()).toBeNull();
    expect(button(AI)).toHaveFocus();
    expect(button(AI)).toHaveAccessibleDescription("You have no games left for now.");
    expect([AI, SIMPLE].filter(isMain)).toEqual([SIMPLE]);
    await user.click(button(AI));
    await server.answer({ error: { code: "no_ai_games_left" } }, 429);
    expect(noAi()).toHaveTextContent(NO_GAMES);
  });
});

describe("no AI games left", () => {
  const CAN_SIGN_IN = { ...guest(), signIn: ["email"] } as ReturnType<typeof guest>;
  const TODAY = "You have no games left against the AI today. The simple rival has no limit.";

  it.each([
    ["en", AI, "Sign in to play more games against the AI. The simple rival has no limit.", "Sign in", TODAY],
    [
      "es",
      "Jugar contra la IA",
      "Inicia sesión para jugar más partidas contra la IA. El rival sencillo no tiene límite.",
      "Iniciar sesión",
      "Hoy ya no te quedan partidas contra la IA. El rival sencillo no tiene límite.",
    ],
    [
      "pt",
      "Jogar contra a IA",
      "Faça login para jogar mais contra a IA. O rival simples não tem limite.",
      "Fazer login",
      "Hoje você não tem mais jogos contra a IA. O rival simples não tem limite.",
    ],
  ] as const)("asks a guest to sign in, and tells an account to wait: %s", async (language, ai, forGuest, signIn, forAccount) => {
    for (const [me, text, hasButton] of [[CAN_SIGN_IN, forGuest, true], [account(), forAccount, false]] as const) {
      const { user, server, unmount } = await openApp({ language, me });
      await user.click(button(ai));
      await server.answer({ error: { code: "no_ai_games_left" } }, 429);
      expect(within(screen.getByRole("dialog")).getByText(text)).toBeVisible();
      const inIt = within(screen.getByRole("dialog"));
      expect(inIt.queryByRole("button", { name: signIn }) !== null).toBe(hasButton);
      expect(inIt.getAllByRole("button").at(-1)).toHaveClass("bg-orange");
      unmount();
    }
  });

  it("opens the dialog to sign in from there, and the focus comes back", async () => {
    const { user, server } = await openApp({ me: CAN_SIGN_IN });
    await user.click(button(AI));
    await server.answer({ error: { code: "no_ai_games_left" } }, 429);
    await user.click(within(noAi()!).getByRole("button", { name: "Sign in" }));
    expect(noAi()).toBeNull();
    expect(screen.getByRole("dialog", { name: "Sign in" })).toBeVisible();
    await user.click(button("Cancel"));
    expect(button(AI)).toHaveFocus();
  });

  it.each(["ai_budget_spent", "not_available"])("offers nothing to sign in for when nobody can have the AI: %s", async (code) => {
    const { user, server } = await openApp({ me: CAN_SIGN_IN });
    await user.click(button(AI));
    await server.answer({ error: { code } }, 503);
    expect(within(noAi()!).queryByRole("button", { name: "Sign in" })).toBeNull();
  });
});

describe("playing again", () => {
  const ENDED = play(started(), ["player", { type: "guess", character: HIDDEN.id }]);
  const again = (opponent: string) => ["/api/games", { opponent, language: "en", previousGameId: "game-1" }];

  it.each([
    ["the AI", { type: "ai", hasStopped: false, isResting: false }, true, "ai"],
    ["the AI, also if the simple rival took over", { type: "simple" }, true, "ai"],
    ["the simple rival", { type: "simple" }, false, "simple"],
  ] as const)("is against %s", async (_, rival, hasAiAnswers, opponent) => {
    const { user, server } = await openGame(ENDED, { rival, hasAiAnswers });
    await user.click(button("Play again"));
    expect(server.asked().at(-1)).toEqual(again(opponent));
  });

  it.each(REASONS)("offers the simple rival without the AI: %s", async (code, status, text) => {
    const { user, server } = await openGame(ENDED, { rival: { type: "simple" }, hasAiAnswers: true });
    await user.click(button("Play again"));
    await server.answer({ error: { code } }, status);
    expect(noAi()).toHaveTextContent(text);
    await user.click(within(noAi()!).getByRole("button", { name: SIMPLE }));
    expect(server.asked().at(-1)).toEqual(again("simple"));
    expect(button("Play again")).toHaveFocus();
  });
});
