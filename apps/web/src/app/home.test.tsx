import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAST } from "@whox-that/core/rival/testing";
import { LANGUAGE_KEY } from "../i18n";
import { guest } from "../session/testing";
import { APP_TITLE } from "./title";
import { button, card, choosing, GAME, isBlocked, MINE, openApp, others, refused, started } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const PLAY = "Play against the simple rival";
const failure = (code: string) => ({ error: { code } });

describe("home", () => {
  it("says what the game is, who the rival is and whose the characters are", async () => {
    await openApp();
    expect(screen.getByRole("heading", { level: 1, name: APP_TITLE })).toBeVisible();
    expect(document.title).toBe(APP_TITLE);
    expect(screen.getByText(/ask good questions and find your rival's/)).toBeVisible();
    expect(button(PLAY)).toHaveAccessibleDescription("It only understands simple questions. No limit.");
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Unofficial fan project. Character names and pictures belong to their owners and come from a third-party API.",
    );
    expect(screen.queryByRole("button", { name: "Continue game" })).toBeNull();
  });

  it("is honest that signing in is not ready", async () => {
    const name = "Sign in";
    const { user, server } = await openApp();
    await user.click(button(name));
    const dialog = screen.getByRole("dialog", { name: "Coming soon" });
    expect(dialog).toHaveTextContent(/not ready yet/);
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button(name)).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me"]);
  });

  it("tells what happens with what the person writes, and only names OpenAI there", async () => {
    const { user, container } = await openApp();
    const link = button("What happens with what you write");
    expect(container).not.toHaveTextContent("OpenAI");
    await user.click(link);
    const dialog = screen.getByRole("dialog", { name: "What happens with what you write" });
    expect(dialog).toHaveTextContent("OpenAI receives what you write");
    expect(dialog).toHaveTextContent("for up to 30 days");
    expect(dialog).toHaveTextContent(
      "OpenAI also receives a code for you, which means nothing outside this game. With it, they can stop somebody who breaks their rules.",
    );
    expect(dialog).toHaveTextContent("A game that you leave ends after 24 hours.");
    expect(dialog).toHaveTextContent("we delete them after 30 days");
    expect(dialog).toHaveTextContent("Your friend only sees your nickname, your questions and your answers.");
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(link).toHaveFocus();
  });

  it("changes the language, also of the next game, and remembers it", async () => {
    const { user, server } = await openApp();
    expect(document.documentElement.lang).toBe("en");
    // The name has the text that is shown, for people who control the page with their voice.
    expect(button("es, Español")).toHaveTextContent("es");
    await user.click(button("es, Español"));
    expect(button("es, Español")).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.lang).toBe("es");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("es");
    await user.click(button("pt, Português"));
    await user.click(button("Jogar contra o rival simples"));
    expect(server.asked().at(-1)).toEqual(["/api/games", { opponent: "simple", language: "pt" }]);
  });

  it("shows some characters on the board, which nobody can press", async () => {
    await openApp();
    await waitFor(() => expect(document.querySelectorAll(".gw-card")).toHaveLength(24));
    expect(document.querySelector(".gw-card")).toHaveAccessibleName(/^\S.*, up$/);
    expect(document.querySelector(".gw-card")?.closest("[inert]")).not.toBeNull();
  });
});

describe("a new game", () => {
  it("starts once, and the home screen waits until it arrives", async () => {
    const { user, server } = await openApp();
    await user.click(button(PLAY));
    await user.click(button(PLAY));
    expect(server.asked()).toEqual(["/api/me", ["/api/games", { opponent: "simple", language: "en" }]]);
    expect(isBlocked(button(PLAY))).toBe(true);
    expect(button(PLAY)).toHaveAccessibleDescription("Getting the cards ready…");
    await server.answer(GAME);
    await server.open();
    expect(button(PLAY)).toHaveFocus();
    await server.show(choosing());
    expect(screen.getByRole("heading", { name: "Choose your character" })).toHaveFocus();
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it.each([
    ["too_many_requests", 429, "Too many tries. Wait some minutes."],
    ["server_full", 503, "There are too many games now. Wait some minutes."],
    ["server_error", 500, "The server has a problem. Try again in a moment."],
  ])("says why it was refused: %s", async (code, httpStatus, text) => {
    const { user, server } = await openApp();
    await user.click(button(PLAY));
    await server.answer(failure(code), httpStatus);
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(button(PLAY)).toHaveFocus();
    await user.click(button(PLAY));
    expect(screen.queryByText(text)).toBeNull();
    expect(server.asked()).toHaveLength(3);
  });

  it("says that there is no connection while it tries to enter", async () => {
    const { user, server } = await openApp();
    await user.click(button(PLAY));
    await server.answer(GAME);
    await server.open();
    await server.lose();
    expect(screen.getByRole("alert")).toHaveTextContent("There is no connection. Trying again…");
    expect(isBlocked(button(PLAY))).toBe(true);
  });
});

describe("who the person is", () => {
  it("is needed first, because a new game could lose another one without a warning", async () => {
    const { user, server } = await openApp({ me: null });
    expect(button(PLAY)).toHaveAccessibleDescription("Looking for an unfinished game…");
    await user.click(button(PLAY));
    expect(server.asked()).toEqual(["/api/me"]);
    await server.fail();
    expect(screen.getByRole("alert")).toHaveTextContent("The server doesn't answer. Check your connection.");
    expect(screen.queryByRole("button", { name: PLAY })).toBeNull();
    await user.click(button("Try again"));
    expect(server.asked()).toEqual(["/api/me", "/api/me"]);
    await server.answer(guest());
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(button("Play against the AI")).toHaveFocus();
    expect(isBlocked(button(PLAY))).toBe(false);
  });
});

describe("an unfinished game", () => {
  it("is continued where it was", async () => {
    const { user, server } = await openApp({ me: guest(GAME) });
    expect(button("Continue game")).toHaveClass("bg-orange");
    expect(button(PLAY)).not.toHaveClass("bg-orange");
    await user.click(button("Continue game"));
    expect(isBlocked(button(PLAY))).toBe(true);
    await server.open();
    expect(server.socket.sent.map(({ data }) => data)).toEqual([GAME]);
    await server.show(started());
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
  });

  it("only ends after asking", async () => {
    const { user, server } = await openApp({ me: guest(GAME) });
    await user.click(button(PLAY));
    const dialog = within(screen.getByRole("dialog", { name: "Start a new game?" }));
    expect(dialog.getByText("You have an unfinished game. If you start another one, this one ends in a draw.")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(dialog.getByRole("button", { name: "Start another one" })).not.toHaveClass("bg-orange");
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(server.asked()).toEqual(["/api/me"]);
    await user.click(button(PLAY));
    await user.click(button("Start another one"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(server.asked()).toHaveLength(2);
  });
});

describe("choosing", () => {
  async function openChoosing() {
    const app = await openApp({ me: guest(GAME) });
    await app.user.click(button("Continue game"));
    await app.server.open();
    await app.server.show(choosing());
    await app.server.reply();
    return app;
  }
  const CONFIRM = "Play with this character";

  it("shows 24 cards and says why it can't go on until one is picked", async () => {
    const { user, server } = await openChoosing();
    const board = await screen.findByRole("group", { name: "Your cards" });
    expect(within(board).getAllByRole("button")).toHaveLength(24);
    expect(button(CONFIRM)).toBeDisabled();
    expect(button(CONFIRM)).toHaveAccessibleDescription("Select a card on the board to continue.");
    await user.click(await card(MINE.name));
    expect(await card(MINE.name)).toHaveAttribute("aria-current", "true");
    await user.click(button(CONFIRM));
    expect(server.actions()).toEqual([{ type: "choose", character: MINE.id }]);
    // It stays until the server says that it is chosen.
    await user.click(await card(others[0]!.name));
    expect(await card(MINE.name)).toHaveAttribute("aria-current", "true");
    await server.reply(refused("server_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem. Try again in a moment.");
    expect(isBlocked(button(CONFIRM))).toBe(false);
  });

  it("can choose at random", async () => {
    const { user, server } = await openChoosing();
    await user.click(button("Choose for me"));
    await user.click(button(CONFIRM));
    const [action] = server.actions() as { character: string }[];
    expect(CAST.map(({ id }) => id)).toContain(action!.character);
  });

  it("can go home, where the game waits", async () => {
    const { user, server } = await openChoosing();
    await user.click(button("Home"));
    expect(server.names()).toEqual(["watch"]);
    await server.answer(guest(GAME));
    expect(button("Continue game")).toBeVisible();
  });
});
