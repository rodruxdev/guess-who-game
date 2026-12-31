import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@whox-that/core/protocol";
import { play } from "@whox-that/core/rival/testing";
import { button, card, HIDDEN, isBlocked, openGame, others, positionOf, refused, said, started } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const PLAYING = { type: "ai", hasStopped: false, isResting: false } as const;
const STOPPED = { ...PLAYING, hasStopped: true };
const RESTING = { ...STOPPED, isResting: true };
const SIMPLE = { type: "simple" } as const;
const GO_ON = "Go on with the simple rival";
const TOOK_OVER = "From here, you play against the simple rival. It keeps the character and the cards of the AI.";
const status = () => screen.getByRole("status");
const chat = () => within(screen.getByRole("log"));

const MY_TURN = started();
const ASKED = play(MY_TURN, ["player", { type: "ask", text: "Is it female?" }]);
const THEIR_TURN = play(MY_TURN, ["player", { type: "endTurn" }]);
const stopped = { rival: STOPPED, rivalTyping: false, hasAiAnswers: true };

describe("which rival plays", () => {
  it("is said in the title and next to its cards", async () => {
    const { server } = await openGame(MY_TURN, { rival: PLAYING });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your game against the AI");
    expect(screen.getByRole("main")).toHaveTextContent("AI: 24 up");
    await server.show(MY_TURN, { rival: SIMPLE });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your game against the simple rival");
    expect(screen.getByRole("main")).toHaveTextContent("Simple rival: 24 up");
  });

  it("is said in the chat of a small screen", async () => {
    const { user, server } = await openGame(MY_TURN, { small: true, rival: PLAYING });
    await user.click(button("Ask a question"));
    expect(screen.getByText("Against the AI")).toBeVisible();
    await server.show(MY_TURN, { rival: SIMPLE });
    expect(screen.getByText("Against the simple rival")).toBeVisible();
  });
});

describe("the AI has stopped", () => {
  it.each([
    ["isn't answering", STOPPED, "The AI isn't answering. Nothing was lost. You can also come back within 24 hours.", "Try again"],
    [
      "is resting",
      RESTING,
      "The AI is resting until tomorrow. Go on with the simple rival, or come back tomorrow, within 24 hours.",
      GO_ON,
    ],
  ])("because it %s: says it, with the best choice in orange", async (_, rival, text, main) => {
    await openGame(ASKED, { ...stopped, rival });
    expect(status()).toHaveTextContent(text);
    expect(screen.queryByText("The rival is typing")).toBeNull();
    expect(["Try again", GO_ON].filter((name) => button(name).classList.contains("bg-orange"))).toEqual([main]);
    expect(screen.getByRole("textbox")).toHaveAttribute("placeholder", "Choose how to go on");
  });

  it.each([
    ["Try again", "tryAgain"],
    [GO_ON, "simple"],
  ])("%s sends it once, and says why it was refused", async (name, choice) => {
    const { user, server } = await openGame(ASKED, stopped);
    await user.click(button(name));
    await user.click(button(name));
    expect(server.socket.sent.slice(1).map(({ name, data }) => [name, data])).toEqual([["rivalChoice", { choice }]]);
    expect(isBlocked(button("Try again"))).toBe(true);
    expect(isBlocked(button(GO_ON))).toBe(true);
    await server.reply(refused("not_available"));
    expect(isBlocked(button(name))).toBe(false);
    expect(screen.getByRole("alert")).toHaveTextContent("That isn't possible now.");
  });

  it("still lets the person move cards", async () => {
    const { user, server } = await openGame(ASKED, stopped);
    const { id, name } = others[0]!;
    await user.click(await card(name));
    expect(server.actions()).toEqual([{ type: "setCard", position: positionOf(ASKED, id), down: true }]);
  });

  it("goes on with the simple rival, with the draft, and says it once", async () => {
    const { user, server } = await openGame(MY_TURN, { rival: PLAYING });
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Is it old?");
    await user.click(button("End turn"));
    await server.reply();
    await server.show(THEIR_TURN, stopped);
    await user.click(button(GO_ON));
    await server.reply();
    const messages = [said("player", "Is it bald?")];
    await server.show(THEIR_TURN, { rival: SIMPLE, hasAiAnswers: true, messages });
    expect(status()).toHaveTextContent("The rival is choosing what to do.");
    await server.show(MY_TURN, { rival: SIMPLE, hasAiAnswers: true, messages: [...messages, said("rival", "Hm")] });
    expect(chat().getAllByText(TOOK_OVER)).toHaveLength(1);
    expect(screen.getByRole("log")).toHaveTextContent(/Is it bald\?.*From here.*Hm/);
    expect(screen.getByRole("textbox", { name: "Your question" })).toHaveValue("Is it old?");
  });

  it("goes on with the AI without saying anything", async () => {
    const { user, server } = await openGame(ASKED, stopped);
    await user.click(button("Try again"));
    await server.reply();
    await server.show(ASKED, { rival: PLAYING, hasAiAnswers: true });
    expect(status()).toHaveTextContent("The rival is reading your question.");
    expect(screen.queryByText(TOOK_OVER)).toBeNull();
  });

  it("opens the chat of a small screen when the simple rival takes over, where it is said", async () => {
    const { user, server } = await openGame(ASKED, { ...stopped, small: true });
    await user.click(button(GO_ON));
    expect(screen.queryByRole("log")).toBeNull();
    await server.reply();
    await server.show(ASKED, { rival: SIMPLE, hasAiAnswers: true });
    expect(chat().getByText(TOOK_OVER)).toBeVisible();
  });
});

describe("a text that OpenAI must not receive", () => {
  it.each([
    ["en", "Your question", "Don't write emails, phone numbers, links or usernames. You don't need them to play."],
    ["es", "Tu pregunta", "No escribas correos, números de teléfono, enlaces ni nombres de usuario. No los necesitas para jugar."],
    ["pt", "Sua pergunta", "Não escreva e-mails, números de telefone, links nem nomes de usuário. Você não precisa deles para jogar."],
  ] as const)("is refused by the server, and stays in the field to change it: %s", async (language, field, text) => {
    const { user, server, i18n } = await openGame(MY_TURN, { rival: PLAYING });
    await act(() => i18n.changeLanguage(language));
    const question = screen.getByRole("textbox", { name: field });
    await user.type(question, "Is it ana@example.com?{Enter}");
    expect(server.actions()).toEqual([{ type: "ask", text: "Is it ana@example.com?" }]);
    await server.reply(refused("contact_details"));
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(question).toHaveValue("Is it ana@example.com?");
    expect(question).toHaveAccessibleDescription(text);

    await user.clear(question);
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    await user.type(question, "Is it old?{Enter}");
    await server.reply();
    expect(question).toHaveValue("");
  });
});

describe("reporting an answer", () => {
  const text = (id: string, role: "player" | "rival", text: string): ChatMessage => ({ id, role, text, status: "sent" });
  /** The first answer has the text of two earlier messages, which aren't answers to a question of the person. */
  const REVIEWING = play(
    started("rival"),
    ["rival", { type: "ask", text: "Is it tall?" }],
    ["player", { type: "answer", text: "Yes" }],
    ["rival", { type: "accept" }],
    ["rival", { type: "endTurn" }],
    ["player", { type: "ask", text: "Is it brave?" }],
    ["rival", { type: "dontKnow" }],
    ["player", { type: "ask", text: "Is it so?" }],
    ["rival", { type: "askToClarify", text: "Yes" }],
    ["player", { type: "ask", text: "Is it female?" }],
    ["rival", { type: "answer", text: "Yes" }],
    ["player", { type: "requestBetter" }],
    ["rival", { type: "answer", text: "Yes, she is" }],
  );
  const messages: ChatMessage[] = [
    text("m0", "rival", "Is it tall?"),
    text("mine", "player", "Yes"),
    text("m1", "player", "Is it brave?"),
    text("m2", "rival", "I can't answer that"),
    text("m3", "player", "Is it so?"),
    text("m4", "rival", "Yes"),
    text("m5", "player", "Is it female?"),
    text("m6", "rival", "Yes"),
    { id: "m7", role: "player", key: "chat.requestBetter", params: {} },
    text("m8", "rival", "Yes, she is"),
  ];
  const ENDED = play(REVIEWING, ["player", { type: "guess", character: HIDDEN.id }]);
  const FIRST = 'Report the answer "Yes" to "Is it female?"';
  const BETTER = 'Report the answer "Yes, she is" to "Is it female?"';
  const reportButtons = () => screen.queryAllByRole("button", { name: /^Report/ }).map((one) => one.ariaLabel);
  const reports = (server: Awaited<ReturnType<typeof openGame>>["server"]) =>
    server.socket.sent.flatMap(({ name, data }) => (name === "report" ? [data] : []));
  const dialog = () => within(screen.getByRole("dialog"));

  it.each([
    ["during the game", REVIEWING],
    ["at the end", ENDED],
  ])("is only possible for the answers to a question of the person: %s", async (_, state) => {
    const { server } = await openGame(state, { rival: PLAYING, hasAiAnswers: true, messages });
    expect(reportButtons()).toEqual([FIRST, BETTER]);
    // The simple rival took over.
    await server.show(state, { rival: SIMPLE, hasAiAnswers: true, messages });
    expect(reportButtons()).toEqual([FIRST, BETTER]);
    await server.show(state, { rival: SIMPLE, hasAiAnswers: false, messages });
    expect(reportButtons()).toEqual([]);
  });

  it("asks first, sends that answer, and remembers it until the end", async () => {
    const { user, server } = await openGame(REVIEWING, { rival: PLAYING, hasAiAnswers: true, messages });
    await user.click(button(FIRST));
    expect(screen.getByRole("dialog", { name: "Report this answer?" })).toHaveTextContent(
      "We can read your question and the answer.",
    );
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(button(FIRST)).toHaveFocus();
    expect(reports(server)).toEqual([]);

    await user.click(button(FIRST));
    await user.dblClick(dialog().getByRole("button", { name: "Report" }));
    expect(isBlocked(dialog().getByRole("button", { name: "Report" }))).toBe(true);
    expect(reports(server)).toEqual([{ messageId: "m6", reason: "wrong_answer" }]);
    await server.reply();
    expect(screen.getByRole("dialog", { name: "Thank you" })).toHaveTextContent("We have your report.");
    expect(dialog().getByRole("button", { name: "Close" })).toHaveFocus();
    await user.click(dialog().getByRole("button", { name: "Close" }));
    const done = 'Reported: the answer "Yes" to "Is it female?"';
    expect(button(done)).toHaveFocus();
    expect(button(done)).toHaveTextContent("Reported");
    await user.click(button(done));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(status()).toHaveTextContent("Read the answer. Is it clear enough?");

    await server.show(ENDED, { rival: PLAYING, hasAiAnswers: true, messages });
    expect(reportButtons()).toEqual([done, BETTER]);
    await server.show(REVIEWING, { id: "game-1", rival: PLAYING, hasAiAnswers: true, messages });
    expect(reportButtons()).toEqual([done, BETTER]);
  });

  it("works at the end, until the server deletes the game", async () => {
    const { user, server } = await openGame(ENDED, { rival: PLAYING, hasAiAnswers: true, messages });
    await user.click(button(BETTER));
    await user.click(dialog().getByRole("button", { name: "Report" }));
    expect(reports(server)).toEqual([{ messageId: "m8", reason: "wrong_answer" }]);
    await server.reply(refused("server_error"));
    expect(dialog().getByRole("alert")).toHaveTextContent("The server has a problem. Try again in a moment.");
    await user.click(dialog().getByRole("button", { name: "Report" }));
    await server.reply(refused("game_not_found"));
    await server.reply(refused("game_not_found"));
    const text = "This game was already deleted, so its answers can't be reported.";
    expect(dialog().getByRole("alert")).toHaveTextContent(text);
    expect(isBlocked(dialog().getByRole("button", { name: "Report" }))).toBe(true);
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(reportButtons()).toEqual([]);
    expect(screen.getByRole("heading", { name: "You win" })).toBeVisible();
  });

  it("waits for the connection, and says it", async () => {
    const { user, server } = await openGame(REVIEWING, { rival: PLAYING, hasAiAnswers: true, messages });
    await user.click(button(FIRST));
    await server.lose();
    expect(dialog().getByText("There is no connection. Trying again…")).toBeVisible();
    await user.click(dialog().getByRole("button", { name: "Report" }));
    expect(reports(server)).toEqual([]);
  });
});
