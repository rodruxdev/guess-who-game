import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type GameState, viewFor } from "@whox-that/core/game";
import { play } from "@whox-that/core/rival/testing";
import { ANA, button, friendStarted, isBlocked, openRoom, refused, rejected, said, send } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const PLAYING = { state: "playing" } as const;
const MY_TURN = friendStarted();
const ASKED = play(MY_TURN, ["player", { type: "ask", text: "Is it old?" }]);
const THEIR_TURN = play(MY_TURN, ["player", { type: "endTurn" }]);
const THEY_ASK = play(THEIR_TURN, ["rival", { type: "ask", text: "Is it bald?" }]);
/** Two minutes to claim the win, from the moment 0 of the server. */
const AWAY = play(MY_TURN, ["rival", { type: "disconnect" }]);

const status = () => screen.getByRole("status");
const log = () => within(screen.getByRole("log"));
const claim = () => screen.queryByRole("button", { name: "Claim the win" });
const inDialog = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
const openGame = (state: GameState, options?: Parameters<typeof openRoom>[2]) => openRoom(PLAYING, state, options);

describe("the name of the friend", () => {
  it.each<[string, GameState, string]>([
    ["my question", MY_TURN, "Ask about Ana's character, or make a guess."],
    ["the answer", ASKED, "Ana is reading your question."],
    ["the question", THEIR_TURN, "Ana's turnAna is choosing what to do."],
    ["my answer", THEY_ASK, "Ana's turnAnswer about your character."],
  ])("is in each step: %s", async (_, state, text) => {
    await openGame(state);
    expect(status()).toHaveTextContent(text);
    expect(screen.getByRole("main")).not.toHaveTextContent(/rival/i);
  });

  it("is over their cards, in the chat and in the guess", async () => {
    const events = [
      { id: "m1", role: "system", key: "event.turnStarted", params: { side: "rival", turnNumber: 1 } },
      said("rival", "Hello"),
      { id: "m3", role: "system", key: "event.guessed", params: { side: "rival", character: "Mira", correct: false } },
    ] as const;
    const { user } = await openGame(MY_TURN, { game: { messages: events } });
    expect(await screen.findByRole("img", { name: "Ana's board: 24 of 24 cards up" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Ana: 24 up");
    for (const text of ["Ana's turn starts.", "Ana:", "Ana guessed Mira. That's not your character."]) {
      expect(log().getByText(text)).toBeInTheDocument();
    }
    await user.click(button("Make a guess"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Who is Ana's character? If you're wrong, your turn ends.");
  });

  it.each([
    ["en", "Guest's turn"],
    ["es", "Turno de Invitado"],
    ["pt", "Vez de Convidado"],
  ] as const)("has a word for who gave none, in %s", async (language, text) => {
    await openRoom({ ...PLAYING, rival: { ...ANA, name: null } }, THEIR_TURN, { language });
    expect(status()).toHaveTextContent(text);
  });

  it("is only text", async () => {
    const name = "<i>{{name}}$t(guest)";
    await openRoom({ ...PLAYING, rival: { ...ANA, name } }, ASKED);
    expect(status()).toHaveTextContent(`${name} is reading your question.`);
  });
});

describe("giving up", () => {
  it("asks first, is the only way out, and sends an action instead of leaving", async () => {
    const { user, server } = await openGame(THEY_ASK);
    expect(screen.queryByRole("button", { name: "Leave" })).toBeNull();
    await user.click(button("Give up"));
    expect(screen.getByRole("dialog", { name: "Give up?" })).toHaveTextContent("Ana wins this game.");
    expect(inDialog("Keep playing")).toHaveFocus();
    expect(inDialog("Keep playing")).toHaveClass("bg-orange");
    await user.click(inDialog("Give up"));
    expect(server.names()).toEqual(["watch", "act"]);
    expect(server.actions()).toEqual([{ type: "surrender" }]);
  });

  it("closes the dialog when the game has ended at the same moment", async () => {
    const { user, server } = await openGame(MY_TURN);
    await user.click(button("Give up"));
    await user.click(inDialog("Give up"));
    const ended = play(MY_TURN, ["rival", { type: "surrender" }]);
    await server.showRoom({ state: "ended" }, ended);
    await server.reply(rejected("game_ended"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "You win" })).toBeVisible();
    expect(screen.queryByText("The game has already moved on.")).toBeNull();
    expect(isBlocked(button("Play again"))).toBe(false);
  });

  it("only talks about the draw after many unknown answers", async () => {
    await openGame(THEY_ASK);
    expect(screen.queryByText(/the game ends in a draw/)).toBeNull();
  });
});

describe("the friend is away", () => {
  const WAIT = "Ana is away. You can wait, or claim the win in 2:00.";

  it("says it in words when it happens, and also when they come back", async () => {
    const { server } = await openGame(MY_TURN, { game: { messages: [said("player", "One")] } });
    await server.showRoom({ ...PLAYING, rival: { ...ANA, connected: false } }, AWAY, { messages: [said("player", "One")] });
    expect(log().getByText("Ana is away.")).toBeVisible();
    expect(screen.getByText(WAIT).closest("[aria-live], [role=status], [role=log]")).toBeNull();
    expect(claim()).toBeNull();
    await server.showRoom(PLAYING, MY_TURN, { messages: [said("player", "One"), said("rival", "Two")] });
    expect(screen.queryByText(WAIT)).toBeNull();
    const lines = screen.getByRole("log").textContent;
    expect(lines).toMatch(/One.*Ana is away\.Ana is back\..*Two/);
  });

  it("offers the win when the time of the server is over, without a message", async () => {
    const { user, server } = await openGame(AWAY, { game: { sentAt: 119_700 } });
    expect(screen.getByText("Ana is away. You can wait, or claim the win in 0:01.")).toBeVisible();
    await waitFor(() => expect(claim()).toBeVisible());
    expect(screen.getByText("Ana is away. You can claim the win.")).toHaveAttribute("aria-live", "polite");
    await user.click(claim()!);
    await user.click(claim()!);
    expect(server.actions()).toEqual([{ type: "claimWin" }]);
  });

  it("goes on when they come back at the same moment", async () => {
    const { user, server } = await openGame(AWAY, { game: { sentAt: 130_000 } });
    await user.click(claim()!);
    await server.reply(rejected("claim_not_available"));
    expect(screen.getByRole("alert")).toHaveTextContent("Your friend is back.");
    await server.showRoom(PLAYING, MY_TURN);
    expect(claim()).toBeNull();
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(screen.getByRole("textbox", { name: "Your question" })).toHaveFocus();
  });

  it("can also be there without playing", async () => {
    // They missed two turns, which only happens with a timer.
    await openGame(MY_TURN, { game: { view: { ...viewFor(MY_TURN, "player"), claimWinAt: 0 } } });
    expect(screen.getByText("Ana isn't playing. You can claim the win.")).toBeVisible();
    expect(claim()).toBeVisible();
  });

  it("is over the board of a small screen, and in the chat when it is open", async () => {
    const { user } = await openGame(AWAY, { small: true });
    const chat = () => screen.getByRole("region", { name: "Chat" });
    expect(screen.getAllByText(WAIT)).toHaveLength(1);
    await user.click(button("Ask a question"));
    expect(within(chat()).getByText(WAIT)).toBeVisible();
    expect(screen.getAllByText(WAIT)).toHaveLength(1);
    expect(screen.getByText("With Ana")).toBeVisible();
  });
});

describe("the cards that the friend moves", () => {
  const lower = (state: GameState, ...positions: number[]) =>
    play(state, ...positions.map((position) => ["rival", { type: "setCard", position, down: true }] as const));
  const told = () => screen.queryByText(/still up/);
  const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

  it("are told together to a screen reader, and only there", async () => {
    const { server } = await openGame(MY_TURN);
    await server.showRoom(PLAYING, lower(MY_TURN, 1));
    await server.showRoom(PLAYING, lower(MY_TURN, 1, 2, 3));
    expect(told()).toBeNull();
    await wait(1_600);
    expect(told()).toHaveTextContent("Ana lowered 3 cards. 21 cards are still up.");
    expect(told()).toHaveAttribute("aria-live", "polite");
    expect(told()).toHaveClass("sr-only");
    await server.showRoom(PLAYING, play(lower(MY_TURN, 1, 2, 3, 4), ["rival", { type: "setCard", position: 1, down: false }]));
    await wait(1_600);
    expect(told()).toHaveTextContent("Ana lowered 1 card. Ana raised 1 card. 21 cards are still up.");
  });
});

describe("a message for a friend", () => {
  it.each([
    [refused("may_be_offensive"), "This message may be offensive. Write it in another way."],
    [refused("link_not_allowed"), "Messages can't have links."],
  ])("keeps the text when it is refused: %j", async (reply, text) => {
    const { user, server } = await openGame(MY_TURN);
    await send(user, "Your question", "See x.com");
    await server.reply(reply);
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(field).toHaveAccessibleDescription(text);
    expect(field).toHaveValue("See x.com");
    // The friend moves a card, which changes nothing here.
    await server.showRoom(PLAYING, play(MY_TURN, ["rival", { type: "setCard", position: 0, down: true }]));
    expect(field).toHaveAccessibleDescription(text);
  });

  it("goes in the language of the chat, and not of the screens", async () => {
    const { user, server } = await openGame(THEY_ASK, { game: { language: "es" } });
    await user.click(button("Yes"));
    expect(server.actions()).toEqual([{ type: "answer", text: "Sí" }]);
  });
});
