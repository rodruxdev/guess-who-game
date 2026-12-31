import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameState } from "@whox-that/core/game";
import type { ChatMessage, RoomMessage } from "@whox-that/core/protocol";
import { play } from "@whox-that/core/rival/testing";
import {
  ANA,
  bothChose,
  button,
  card,
  friendGame,
  friendStarted,
  HIDDEN,
  isBlocked,
  MINE,
  openApp,
  openRoom,
  others,
  person,
  positionOf,
  refused,
  rejected,
  ROOM,
  WAITING,
} from "./testing";
import { NOTICE_ID } from "./ui/SendButton";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const CALL = { callMode: true };
const PLAYING = {
  state: "playing",
  settings: { language: "en", timerMinutes: null, callMode: true },
} as const satisfies Partial<RoomMessage>;
const START = friendStarted(CALL);
const [WRONG, OTHER] = [others[0]!, others[1]!];
const guessed = (id: string, side: "player" | "rival", character: string, correct = false): ChatMessage => ({
  id,
  role: "system",
  key: "event.guessed",
  params: { side, character, correct },
});
const openCall = (state: GameState = START, options?: Parameters<typeof openRoom>[2]) => openRoom(PLAYING, state, options);

const list = () => screen.getByRole("log", { name: "Guesses" });
const inDialog = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
async function guess(user: Awaited<ReturnType<typeof openRoom>>["user"], { name }: { name: string }) {
  await user.click(button("Make a guess"));
  await user.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
  await user.click(button(`Guess ${name}`));
}

describe("a game on a call", () => {
  it("goes from the form to the end, with a wrong guess of each one", async () => {
    const { user, server } = await openApp();
    await user.click(button("Play with a friend"));
    await user.click(screen.getByRole("radio", { name: "On a call" }));
    await user.click(button("Create the room"));
    expect(server.asked().at(-1)).toEqual([
      "/api/rooms",
      { language: "en", timerMinutes: null, callMode: true, nickname: null },
    ]);
    await server.answer(ROOM);
    await server.open();
    await server.showRoom({ ...PLAYING, ...WAITING });
    await server.reply();
    await server.showRoom({ ...PLAYING, state: "choosing" }, friendGame(CALL));
    const chosen = { hasChosen: true };
    const ready = { ...PLAYING, state: "choosing", player: person(null, chosen), rival: { ...ANA, ...chosen } } as const;
    await server.showRoom(ready, bothChose(CALL));
    await user.click(button("Start the game"));
    await server.showRoom(PLAYING, START);
    await server.reply();
    expect(screen.getByRole("heading", { name: "Your game with Koala" })).toHaveFocus();
    expect(list()).toHaveTextContent("Nobody has guessed yet.");

    await user.click(await card(WRONG.name));
    await server.reply();
    const lowered = play(START, ["player", { type: "setCard", position: positionOf(START, WRONG.id), down: true }]);
    await server.showRoom(PLAYING, lowered);
    expect(screen.getByRole("main")).toHaveTextContent("You: 23 up");
    expect(screen.getByRole("main")).toHaveTextContent("Koala: 24 up");

    await guess(user, WRONG);
    const mine = play(lowered, ["player", { type: "guess", character: WRONG.id }]);
    const messages = [guessed("m1", "player", WRONG.name)];
    await server.showRoom(PLAYING, mine, { messages });
    await server.reply();
    const both = play(mine, ["rival", { type: "guess", character: OTHER.id }]);
    messages.push(guessed("m2", "rival", OTHER.name));
    await server.showRoom(PLAYING, both, { messages });
    expect(list()).toHaveTextContent(
      `You guessed ${WRONG.name}. It's someone else.Koala guessed ${OTHER.name}. That's not your character.`,
    );
    expect(list()).not.toHaveTextContent("Nobody has guessed yet.");

    await guess(user, HIDDEN);
    expect(server.actions()).toEqual([
      { type: "setCard", position: positionOf(START, WRONG.id), down: true },
      { type: "guess", character: WRONG.id },
      { type: "guess", character: HIDDEN.id },
    ]);
    await server.showRoom({ ...PLAYING, state: "ended" }, play(both, ["player", { type: "guess", character: HIDDEN.id }]));
    await server.reply();
    expect(screen.getByRole("heading", { name: "You win" })).toHaveFocus();
    const guesses = within(screen.getByRole("list", { name: "Guesses" })).getAllByRole("listitem");
    expect(guesses.map(({ textContent }) => textContent)).toEqual([
      `You guessed${WRONG.name}: Wrong`,
      `Koala guessed${OTHER.name}: Wrong`,
      `You guessed${HIDDEN.name}: Right`,
    ]);
    expect(screen.queryByText("Questions and guesses")).toBeNull();
  });

  it.each([false, true])("has nothing of the game with turns, and its guesses need no button (small screen: %s)", async (small) => {
    const messages = [guessed("m1", "player", WRONG.name), guessed("m2", "rival", OTHER.name)];
    const { container } = await openCall(START, { small, game: { messages } });
    const cards = await screen.findByRole("group", { name: "Your cards" });
    expect(cards.closest("[data-turn]")).toHaveAttribute("data-turn", "none");
    expect(list()).toBeVisible();
    expect(list()).toHaveTextContent(/You guessed .* someone else\.Koala guessed .* your character\.$/);
    // There is no place for the header there, so what to do is the first line.
    expect(screen.getAllByText("Ask on the call. Lower cards and guess whenever you want.")).toHaveLength(small ? 2 : 1);
    for (const text of ["You: 24 up", "Koala: 24 up"]) expect(screen.getByRole("main")).toHaveTextContent(text);
    expect(container).not.toHaveTextContent(/turn|chat|question|answer|\d:\d\d/i);
    expect(screen.queryByRole("textbox")).toBeNull();
    const panel = within(screen.getByRole("region", { name: "Guesses" }));
    const buttons = panel.getAllByRole("button").map(({ textContent }) => textContent);
    expect(buttons).toEqual(["Give up", "Leave and report", "Make a guess"]);
    // The friend asks about it. A small screen hides the one of the header with CSS, and has its own.
    expect(panel.getAllByText(MINE.name)).toHaveLength(small ? 2 : 1);
    expect(button("Make a guess")).toHaveClass("bg-orange");
    // The cards can always move.
    expect(isBlocked(await card(WRONG.name))).toBe(false);
  });

  it("says what a wrong guess costs here", async () => {
    const { user } = await openCall();
    await user.click(button("Make a guess"));
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Who is Koala's character? You both see a wrong guess, and it has no other cost. After 3 guesses in 30 seconds, you have to wait a moment.",
    );
    expect(screen.getByRole("dialog")).not.toHaveTextContent(/turn/);
  });

  it("asks before giving up", async () => {
    const { user, server } = await openCall();
    await user.click(button("Give up"));
    expect(screen.getByRole("dialog", { name: "Give up?" })).toHaveTextContent("Koala wins this game.");
    await user.click(inDialog("Give up"));
    expect(server.actions()).toEqual([{ type: "surrender" }]);
  });

  it("says that nobody guessed, when the game ended without it", async () => {
    await openRoom({ ...PLAYING, state: "ended" }, play(START, ["rival", { type: "surrender" }]));
    expect(screen.getByRole("heading", { name: "Guesses" })).toBeVisible();
    expect(screen.getByText("Nobody guessed in this game.")).toBeVisible();
  });
});

describe("a guess that is refused", () => {
  const WAIT = "Wait a moment before another guess.";

  it.each([false, true])("asks to wait after too many, until the next try (small screen: %s)", async (small) => {
    const { user, server } = await openCall(START, { small });
    await guess(user, WRONG);
    expect(isBlocked(button("Make a guess"))).toBe(false);
    await server.reply(refused("too_many_messages"));
    expect(screen.getAllByText(WAIT)).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(WAIT);
    // The friend moves a card, which doesn't change it.
    await server.showRoom(PLAYING, play(START, ["rival", { type: "setCard", position: 0, down: true }]));
    expect(screen.getByRole("alert")).toHaveTextContent(WAIT);
    await user.click(button("Make a guess"));
    expect(screen.queryByText(WAIT)).toBeNull();
  });

  it("only talks about guesses if it was one", async () => {
    const { user, server } = await openCall();
    await user.click(await card(WRONG.name));
    await server.reply(refused("too_many_messages"));
    expect(screen.getByRole("alert")).toHaveTextContent("You are going too fast. Wait a moment.");
  });

  it("says that the server has a problem", async () => {
    const { user, server } = await openCall();
    await guess(user, WRONG);
    await server.reply(refused("server_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem.");
  });

  it("says nothing when the friend won at the same moment", async () => {
    const { user, server } = await openCall();
    await guess(user, HIDDEN);
    await server.showRoom({ ...PLAYING, state: "ended" }, play(START, ["rival", { type: "guess", character: MINE.id }]));
    await server.reply(rejected("game_ended"));
    expect(screen.getByRole("heading", { name: "You lose" })).toBeVisible();
    expect(screen.queryByText("The game has already moved on.")).toBeNull();
  });

  it("waits for the connection", async () => {
    const { user, server } = await openCall(START, { small: true });
    await user.click(button("Make a guess"));
    await user.click(screen.getByRole("radio", { name: new RegExp(`^${WRONG.name}`) }));
    await server.lose();
    expect(isBlocked(button(`Guess ${WRONG.name}`))).toBe(true);
    await user.click(button(`Guess ${WRONG.name}`));
    expect(server.actions()).toEqual([]);
    expect(document.getElementById(NOTICE_ID)).toHaveTextContent("There is no connection. Trying again…");
  });
});

describe("a friend who goes away from a call", () => {
  const AWAY = play(START, ["rival", { type: "disconnect" }]);

  it("is told once, and then the person can wait or win", async () => {
    const { user, server } = await openCall();
    await server.showRoom({ ...PLAYING, rival: { ...ANA, connected: false } }, AWAY, { sentAt: 119_700 });
    expect(screen.getByText("Koala is away.").closest("[aria-live]")).toHaveClass("sr-only");
    expect(screen.getByText("Koala is away. You can wait, or claim the win in 0:01.")).toBeVisible();
    expect(list()).toHaveTextContent(/^Nobody has guessed yet\.$/);
    await waitFor(() => expect(button("Claim the win")).toBeVisible());
    await user.click(button("Claim the win"));
    expect(server.actions()).toEqual([{ type: "claimWin" }]);
    await server.reply(rejected("claim_not_available"));
    await server.showRoom(PLAYING, START);
    expect(screen.getByText("Koala is back.").closest("[aria-live]")).toHaveClass("sr-only");
    // The button is gone, but not the focus.
    expect(button("Make a guess")).toHaveFocus();
  });
});
