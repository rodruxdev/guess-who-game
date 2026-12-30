import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type GameState, MAX_MESSAGE_LENGTH } from "@whox-that/core/game";
import { CAST, play } from "@whox-that/core/rival/testing";
import {
  button,
  card,
  choosing,
  HIDDEN,
  isBlocked,
  MINE,
  openGame,
  others,
  positionOf,
  refused,
  rejected,
  said,
  send,
  started,
} from "./testing";

afterEach(() => vi.unstubAllGlobals());

const status = () => screen.getByRole("status");
const chat = () => screen.getByRole("log");
const QUESTION = "Is it female?";
const [OTHER] = others;

/* The states of a game, in the order of a turn. */
const MY_TURN = started();
const ASKED = play(MY_TURN, ["player", { type: "ask", text: QUESTION }]);
const ANSWERED = play(ASKED, ["rival", { type: "answer", text: "Yes, that fits." }]);
const LOWERING = play(ANSWERED, ["player", { type: "accept" }]);
const THEIR_TURN = started("rival");
const THEY_ASK = play(THEIR_TURN, ["rival", { type: "ask", text: "Is your character bald?" }]);
const unknown = (times: number) =>
  Array.from({ length: times }).reduce<GameState>(
    (state) => play(state, ["player", { type: "dontKnow" }], ["rival", { type: "ask", text: "Is your character tall?" }]),
    THEY_ASK,
  );
const lastCard = play(
  LOWERING,
  ...LOWERING.sides.player.positions.flatMap((id, position) =>
    id === OTHER!.id ? [] : [["player", { type: "setCard", position, down: true }] as const],
  ),
);

describe("each step", () => {
  it.each<[string, GameState, string]>([
    ["my question", MY_TURN, "Ask about the rival's character, or make a guess."],
    ["the answer of the rival", ASKED, "The rival is reading your question."],
    ["my review", ANSWERED, "Read the answer. Is it clear enough?"],
    ["my cards", LOWERING, "Lower the cards that don't fit."],
    ["my last card", lastCard, "Only one card is up. Guess it, or end your turn."],
    ["the question of the rival", THEIR_TURN, "The rival is choosing what to do."],
    ["my answer", THEY_ASK, "Answer about your character."],
  ])("says what the game waits for: %s", async (_, state, text) => {
    await openGame(state);
    expect(status()).toHaveTextContent(state === THEIR_TURN || state === THEY_ASK ? "Rival's turn" : "Your turn");
    expect(status()).toHaveTextContent(text);
  });

  it.each<[string, GameState, object]>([
    ["End turn", MY_TURN, { type: "endTurn" }],
    ["Accept answer", ANSWERED, { type: "accept" }],
    ["Ask for a better answer (2 left)", ANSWERED, { type: "requestBetter" }],
    ["End turn", ANSWERED, { type: "endTurn" }],
    ["End turn", LOWERING, { type: "endTurn" }],
    ["Yes", THEY_ASK, { type: "answer", text: "Yes" }],
    ["No", THEY_ASK, { type: "answer", text: "No" }],
    ["I don't know", THEY_ASK, { type: "dontKnow" }],
    ["Ask for a clearer question (2 left)", THEY_ASK, { type: "askToClarify" }],
  ])("sends once with %s, and waits for the reply", async (name, state, action) => {
    const { user, server } = await openGame(state);
    await user.click(button(name));
    await user.click(button(name));
    expect(server.actions()).toEqual([action]);
    expect(isBlocked(button(name))).toBe(true);
    expect(button(name)).toHaveFocus();
    await server.reply(refused("server_error"));
    expect(isBlocked(button(name))).toBe(false);
    expect(button(name)).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem. Try again in a moment.");
  });

  it("says yes and no in the language of the chat", async () => {
    const { user, server } = await openGame(THEY_ASK, { language: "pt" });
    await user.click(button("Yes"));
    await server.reply();
    await user.click(button("No"));
    expect(server.actions()).toEqual([{ type: "answer", text: "Sim" }, { type: "answer", text: "Não" }]);
  });

  it("offers fewer requests as they are used", async () => {
    const again = play(ANSWERED, ["player", { type: "requestBetter" }], ["rival", { type: "answer", text: "Yes." }]);
    const { server } = await openGame(again);
    expect(button("Ask for a better answer (1 left)")).toBeVisible();
    await server.show(play(THEY_ASK, ["player", { type: "askToClarify" }], ["rival", { type: "ask", text: "Old?" }]));
    expect(button("Ask for a clearer question (1 left)")).toBeVisible();
  });
});

describe("the cards", () => {
  const [one, two] = [others[0]!, others[1]!].map(({ id, name }) => ({ name, position: positionOf(LOWERING, id) }));
  const lower = ({ position }: { position: number }, down = true) => ({ type: "setCard", position, down }) as const;
  const up = () => screen.getByRole("main").textContent?.match(/You: (\d+) up/)?.[1];
  /** What a screen reader hears when a card goes back. */
  const heard = () => screen.queryByText(/ again\.$/);

  it("move at the click, everywhere, and are sent in the order of the person", async () => {
    const { user, server } = await openGame(LOWERING);
    expect(up()).toBe("24");
    await user.click(await card(one!.name));
    await user.click(await card(two!.name));
    for (const { name } of [one!, two!]) expect(await card(name)).toHaveAccessibleName(`${name}, down`);
    expect(up()).toBe("22");
    await user.click(button("Make a guess"));
    expect(screen.getByRole("radio", { name: new RegExp(`^${one!.name}.*Down$`) })).toBeInTheDocument();
    expect(screen.getAllByRole("radio", { name: /Down$/ })).toHaveLength(2);
    await user.click(button("Cancel"));
    // The buttons don't wait for the cards.
    await user.click(button("End turn"));
    expect(server.actions()).toEqual([lower(one!), lower(two!), { type: "endTurn" }]);
    await server.show(play(LOWERING, ["player", lower(one!)]));
    expect(up()).toBe("22");
    expect(heard()).toBeNull();
  });

  it("go back when the server refuses them, and say why and which, without moving the focus", async () => {
    const { user, server } = await openGame(LOWERING);
    (await card(one!.name)).focus();
    await user.keyboard("{Enter}");
    expect(up()).toBe("23");
    await server.reply(refused("too_many_messages"));
    expect(await card(one!.name)).toHaveAccessibleName(`${one!.name}, up`);
    expect(await card(one!.name)).toHaveFocus();
    expect(up()).toBe("24");
    expect(screen.getByRole("alert")).toHaveTextContent("You are going too fast. Wait a moment.");
    expect(heard()).toHaveTextContent(`${one!.name} is up again.`);
    expect(heard()!.closest("[aria-live=polite]")).toHaveClass("sr-only");
    // Until the next one, so the same words can be heard again.
    await user.keyboard("{Enter}");
    expect(heard()).toBeNull();
  });

  it("follow two quick clicks on the same one", async () => {
    const { user, server } = await openGame(LOWERING);
    await user.dblClick(await card(OTHER!.name));
    expect(server.actions()).toEqual([lower(one!), lower(one!, false)]);
    expect(await card(OTHER!.name)).toHaveAccessibleName(`${OTHER!.name}, up`);
    // The first one is refused, so the second one changes nothing. The card is as the person wants it.
    act(() => server.socket.sent.at(-2)!.answer(refused("too_many_messages")));
    await server.reply(rejected("card_unchanged"));
    expect(screen.getByRole("alert")).toHaveTextContent("You are going too fast. Wait a moment.");
    expect(await card(OTHER!.name)).toHaveAccessibleName(`${OTHER!.name}, up`);
    expect(heard()).toBeNull();
  });

  it("still say why one went back when another one works", async () => {
    const { user, server } = await openGame(LOWERING);
    await user.click(await card(one!.name));
    await user.click(await card(two!.name));
    act(() => server.socket.sent.at(-2)!.answer(refused("too_many_messages")));
    await server.reply();
    expect(up()).toBe("23");
    expect(heard()).toHaveTextContent(`${one!.name} is up again.`);
    expect(screen.getByRole("alert")).toHaveTextContent("You are going too fast. Wait a moment.");
  });

  it("say that they go too fast only until the next one", async () => {
    const { user, server } = await openGame(LOWERING);
    await user.click(await card(OTHER!.name));
    await server.reply(refused("too_many_messages"));
    expect(screen.getByRole("alert")).toHaveTextContent("You are going too fast. Wait a moment.");
    await user.click(await card(OTHER!.name));
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("say nothing about the problem of a text", async () => {
    const { user, server } = await openGame();
    await send(user, "Your question", "Is it Mira?");
    await server.reply(rejected("message_too_long"));
    await user.click(await card(OTHER!.name));
    await server.reply();
    expect(screen.getByRole("alert")).toHaveTextContent("That message is too long. Make it shorter.");
  });
});

describe("writing", () => {
  const field = (name = "Your question") => screen.getByRole("textbox", { name });

  it("shows what arrives, and closes the field while the rival thinks", async () => {
    const { user, server } = await openGame();
    await send(user, "Your question", QUESTION);
    expect(server.actions()).toEqual([{ type: "ask", text: QUESTION }]);
    await server.show(ASKED, { messages: [said("player", QUESTION)] });
    await server.reply();
    expect(within(chat()).getByText(QUESTION)).toBeVisible();
    expect(screen.getByText("The rival is typing")).toBeInTheDocument();
    expect(field("Message")).toHaveAttribute("readonly");
    expect(field("Message")).toHaveAttribute("placeholder", "Wait for the answer");
    await server.show(ANSWERED, { messages: [said("player", QUESTION), said("rival", "Yes, that fits.")] });
    expect(within(chat()).getByText("Yes, that fits.")).toBeVisible();
    expect(screen.queryByText("The rival is typing")).toBeNull();
  });

  it("keeps the text until the server accepts it, and what was written meanwhile", async () => {
    const { user, server } = await openGame();
    await send(user, "Your question", QUESTION);
    await user.type(field(), "{Enter}");
    expect(server.actions()).toHaveLength(1);
    expect(field()).toHaveValue(QUESTION);
    await server.reply(refused("too_many_messages"));
    expect(field()).toHaveValue(QUESTION);
    expect(field()).toHaveAccessibleDescription("You are going too fast. Wait a moment.");
    await user.type(field(), "{Enter}");
    await user.type(field(), " Or male?");
    await server.reply();
    expect(field()).toHaveValue(`${QUESTION} Or male?`);
    await user.type(field(), "{Enter}");
    await server.reply();
    expect(field()).toHaveValue("");
  });

  it("adds a line with Shift+Enter, and doesn't send an empty message", async () => {
    const { user, server } = await openGame();
    await user.type(field(), "  {Enter}");
    await user.clear(field());
    await user.type(field(), "One{Shift>}{Enter}{/Shift}two");
    expect(field()).toHaveValue("One\ntwo");
    expect(server.actions()).toEqual([]);
  });

  it("stops at the limit of the rules, also with a keyboard that goes past it", async () => {
    const { user, server } = await openGame();
    await user.click(field());
    await user.paste("a".repeat(MAX_MESSAGE_LENGTH + 5));
    expect(field()).toHaveValue("a".repeat(MAX_MESSAGE_LENGTH));
    const text = "a".repeat(MAX_MESSAGE_LENGTH + 1);
    fireEvent.change(field(), { target: { value: text } });
    await user.type(field(), "{Enter}");
    expect(field()).toHaveAccessibleDescription("That message is too long. Make it shorter.");
    expect(field()).toHaveValue(text);
    expect(server.actions()).toEqual([]);
  });

  it.each([
    [rejected("names_secret"), "Don't name your character. Describe it another way."],
    [rejected("not_your_turn"), "The game has already moved on."],
    [rejected("clarify_not_available"), "That isn't possible now."],
    [refused("invalid_request"), "Something went wrong. Reload the page and try again."],
  ])("says why an answer was refused, until it is changed: %j", async (reply, text) => {
    const { user, server } = await openGame(THEY_ASK);
    await send(user, "Your answer", "I am Mira");
    await server.reply(reply);
    expect(field("Your answer")).toHaveAccessibleDescription(text);
    expect(field("Your answer")).toBeInvalid();
    expect(field("Your answer")).toHaveValue("I am Mira");
    await user.type(field("Your answer"), "!");
    expect(field("Your answer")).toBeValid();
  });
});

describe("guessing", () => {
  const named = `Is it ${OTHER!.name}?`;
  const field = () => screen.getByRole("textbox", { name: "Your question" });

  it("asks to confirm when a question names a character, and keeps the text if not", async () => {
    const { user, server } = await openGame();
    await send(user, "Your question", named);
    await server.reply(rejected("guess_needs_confirmation", [OTHER!.id]));
    await user.click(within(screen.getByRole("dialog", { name: named })).getByRole("button", { name: "Keep asking" }));
    expect(field()).toHaveValue(named);
    await user.type(field(), "{Enter}");
    await server.reply(rejected("guess_needs_confirmation", [OTHER!.id]));
    await user.click(button(`Guess ${OTHER!.name}`));
    expect(server.actions().at(-1)).toEqual({ type: "guess", character: OTHER!.id });
    expect(field()).toHaveValue(named);
    await server.reply();
    expect(field()).toHaveValue("");
  });

  it("chooses between several named characters", async () => {
    const { user, server } = await openGame();
    await send(user, "Your question", "Is it one of them?");
    await server.reply(rejected("guess_needs_confirmation", [others[0]!.id, others[1]!.id]));
    const dialog = within(screen.getByRole("dialog", { name: "Make a guess" }));
    expect(dialog.getAllByRole("radio")).toHaveLength(2);
    expect(dialog.getByRole("button", { name: "Make a guess" })).toBeDisabled();
  });

  it.each([["asking", MY_TURN], ["reading the answer", ANSWERED], ["lowering cards", LOWERING]])(
    "is possible while %s, with any character",
    async (_, state) => {
      const { user, server } = await openGame(state);
      await user.click(button("Make a guess"));
      expect(screen.getAllByRole("radio")).toHaveLength(24);
      await user.click(screen.getByRole("radio", { name: new RegExp(`^${OTHER!.name}`) }));
      await user.click(button(`Guess ${OTHER!.name}`));
      expect(server.actions()).toEqual([{ type: "guess", character: OTHER!.id }]);
    },
  );

  it("offers the last card up", async () => {
    const { user } = await openGame(lastCard);
    await user.click(button(`Guess ${OTHER!.name}`));
    expect(screen.getByRole("dialog", { name: `Is it ${OTHER!.name}?` })).toBeVisible();
  });
});

describe("the end", () => {
  const ENDED = play(ANSWERED, ["player", { type: "guess", character: HIDDEN.id }]);

  it("shows both characters and the history, and the answers that didn't match when they arrive", async () => {
    const answered = play(THEY_ASK, ["player", { type: "answer", text: "Yes" }], ["rival", { type: "guess", character: MINE.id }]);
    const { server } = await openGame(THEY_ASK);
    await server.show(answered);
    await waitFor(() => expect(screen.getByRole("heading", { name: "You lose" })).toHaveFocus());
    expect(screen.getByRole("figure", { name: "The rival's character" })).toHaveTextContent(HIDDEN.name);
    expect(screen.getByRole("figure", { name: "Your character" })).toHaveTextContent(MINE.name);
    const mismatch = "This answer didn't match your character";
    expect(screen.queryByText(mismatch)).toBeNull();
    await server.show(answered, { mismatches: [1] });
    expect(screen.getByText(mismatch)).toBeVisible();
  });

  it("plays again with the same connection, and stays there until the next game arrives", async () => {
    const { user, server } = await openGame(ENDED);
    expect(screen.getByRole("heading", { name: "You win" })).toBeVisible();
    await user.click(button("Play again"));
    const body = { opponent: "simple", language: "en", previousGameId: "game-1" };
    expect(server.asked().at(-1)).toEqual(["/api/games", body]);
    await server.answer({ error: { code: "server_full" } }, 503);
    expect(screen.getByRole("alert")).toHaveTextContent("There are too many games now. Wait some minutes.");
    await user.click(button("Play again"));
    await server.answer({ gameId: "game-2" });
    expect(isBlocked(button("Play again"))).toBe(true);
    await server.show(choosing(), { id: "game-2" });
    expect(screen.getByRole("heading", { name: "Choose your character" })).toHaveFocus();
    expect(button("Play with this character")).toBeDisabled();
    expect(server.socket.attempts).toBe(1);
  });

  it("stays when the person opens the game in another place", async () => {
    const { server } = await openGame(ENDED);
    await server.close("opened_elsewhere");
    expect(screen.getByRole("heading", { name: "You win" })).toBeVisible();
  });
});

describe("dialogs that can lose something", () => {
  /** The first button gets the focus, and only one is in the main color. */
  const expectSafe = (safe: string, risky: string) => {
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: safe })).toHaveFocus();
    expect(dialog.getByRole("button", { name: safe })).toHaveClass("bg-orange");
    expect(dialog.getByRole("button", { name: risky })).not.toHaveClass("bg-orange");
  };

  it("offer to surrender after 5 unknown answers, and ask first", async () => {
    const { user, server } = await openGame(unknown(4));
    expect(screen.queryByRole("button", { name: "Give up" })).toBeNull();
    await server.show(unknown(5));
    await user.click(button("Give up"));
    expectSafe("Keep playing", "Give up");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Give up" }));
    expect(server.actions()).toEqual([{ type: "surrender" }]);
  });

  it("leave the game without losing it, and offer to go on", async () => {
    const { user, server } = await openGame();
    await user.click(button("Leave"));
    expectSafe("Keep playing", "Leave");
    await user.click(button("Keep playing"));
    expect(status()).toHaveTextContent("Your turn");
    await user.click(button("Leave"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    // The message `leave` would be a loss.
    expect(server.names()).toEqual(["watch"]);
    expect(server.socket.active).toBe(false);
    expect(server.asked()).toEqual(["/api/me", "/api/me"]);
  });
});

describe("a simple rival that has stopped", () => {
  it("can be asked again, without losing what was written", async () => {
    const { user, server } = await openGame(ASKED, { rivalTyping: false });
    expect(status()).toHaveTextContent("The rival didn't respond. Nothing was lost.");
    await user.click(button("Try again"));
    expect(server.names()).toEqual(["watch", "watch"]);
    expect(isBlocked(button("Try again"))).toBe(true);
    await server.show(ASKED);
    await server.reply();
    expect(status()).toHaveTextContent("The rival is reading your question.");
  });
});

it("stops when another tab plays, without losing the game", async () => {
  const { server, unmount } = await openGame();
  act(() => unmount());
  expect(server.names()).toEqual(["watch"]);
  expect(server.socket.active).toBe(false);
});

it("has a name for each card without a picture", async () => {
  await openGame();
  for (const { name } of CAST) expect(await card(name)).toHaveTextContent(name);
  expect(document.querySelector("img")).toBeNull();
});
