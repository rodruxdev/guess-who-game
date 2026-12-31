import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { questionsFor } from "@whox-that/core/characters";
import type { GameState, PlayerAction } from "@whox-that/core/game";
import { CAST, play } from "@whox-that/core/rival/testing";
import { questionText, type QuestionCode } from "@whox-that/core/shared";
import { button, friendStarted, isBlocked, openGame, openRoom, refused } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const PLAYING = { state: "playing" } as const;
const BROWN = "Does your character have brown hair?";
const MY_TURN = friendStarted();
const askReady = (question: QuestionCode) => ({ type: "askReady", question }) as const;
const asked = (state: GameState, question: QuestionCode = "hairColor:brown") => play(state, ["player", askReady(question)]);
const ASKED = asked(MY_TURN);
const answered = (state: GameState, answer: Extract<PlayerAction, { type: "answerReady" }>["answer"]) =>
  play(state, ["rival", { type: "answerReady", answer }]);
const NEXT_TURN = play(answered(ASKED, "no"), ["player", { type: "endTurn" }], ["rival", { type: "endTurn" }]);

const open = (state: GameState, options?: Parameters<typeof openRoom>[2]) => openRoom(PLAYING, state, options);
const topic = (name: string) => screen.getByRole("radio", { name });
const list = () => screen.getByRole("list", { name: "Questions" });
const names = () => within(list()).getAllByRole("button").map(({ textContent }) => textContent.trim());
const question = (name: string | RegExp) => within(list()).getByRole("button", { name });
const log = () => screen.getByRole("log");

describe("choosing a question for a friend", () => {
  it("takes the place of writing, with only the ones that fit these characters", async () => {
    const { user } = await open(MY_TURN);
    expect(screen.queryByRole("textbox")).toBeNull();
    const topics = within(screen.getByRole("group", { name: "Topic" })).getAllByRole("radio");
    expect(topics.map((one) => one.closest("label")!.textContent)).toEqual([
      "Hair and eyes",
      "Face and body",
      "Clothes",
      "Home and groups",
      "Abilities",
      "Life and work",
      "Age and kind",
    ]);
    const textsOf = (wanted: string) =>
      questionsFor(CAST).flatMap(({ code, topic: of }) => (of === wanted ? [questionText(code, "en")] : []));
    expect(topic("Hair and eyes")).toBeChecked();
    expect(names()).toEqual(textsOf("hairAndEyes"));
    expect(names()).not.toContain("Does your character have white hair?");
    await user.click(topic("Abilities"));
    expect(names()).toEqual(textsOf("abilities"));
  });

  it("asks with one click, once, and then waits", async () => {
    const { user, server } = await open(MY_TURN);
    await user.click(question(BROWN));
    await user.click(question(BROWN));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(server.actions()).toEqual([askReady("hairColor:brown")]);
    expect(isBlocked(question(BROWN))).toBe(true);
    await server.showRoom(PLAYING, ASKED);
    await server.reply();
    expect(screen.getByRole("status")).toHaveTextContent("Koala is reading your question.");
    expect(screen.queryByRole("list", { name: "Questions" })).toBeNull();
    // Its button is gone, and there is no field.
    expect(log()).toHaveFocus();
  });

  it("only needs the keyboard", async () => {
    const { user, server } = await open(NEXT_TURN);
    await user.click(topic("Hair and eyes"));
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(topic("Clothes")).toBeChecked();
    await user.tab();
    expect(question("Does your character wear a necklace?")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(server.actions()).toEqual([askReady("traits:necklace")]);
  });

  it("goes from the messages back to the topics in the next turn", async () => {
    const { user, server } = await open(MY_TURN);
    await user.click(question(BROWN));
    await server.showRoom(PLAYING, ASKED);
    await server.reply();
    await server.showRoom(PLAYING, play(ASKED, ["rival", { type: "dontKnow" }]));
    expect(screen.getByRole("status")).toHaveTextContent("Keep your turn and ask a different question.");
    expect(topic("Hair and eyes")).toHaveFocus();
  });

  it("marks what I have already asked with its last answer, and I can ask it again", async () => {
    let state = play(ASKED, ["rival", { type: "dontKnow" }]);
    state = play(asked(state, "hairColor:black"), ["rival", { type: "dontKnow" }]);
    state = play(answered(asked(state), "yes"), ["player", { type: "endTurn" }]);
    // What the friend asks isn't mine.
    state = play(state, ["rival", askReady("hairColor:gray")], ["player", { type: "answerReady", answer: "no" }], ["rival", { type: "endTurn" }]);
    const late = asked(play(state, ["rival", { type: "setCard", position: 0, down: true }]), "hairPresent:no");
    const { user, server } = await open({ ...late, phase: "asking" });
    expect(names().slice(0, 4)).toEqual([
      "Does your character have black hair? Already asked: I don't know",
      `${BROWN} Already asked: Yes`,
      "Does your character have gray hair?",
      "Is your character bald? Already asked: No answer",
    ]);
    await user.click(question(`${BROWN} Already asked: Yes`));
    expect(server.actions()).toEqual([askReady("hairColor:brown")]);
  });

  it("remembers the topic and the place in each one for the next turn", async () => {
    const { user, server } = await open(MY_TURN);
    const scrollTo = (top: number) => fireEvent.scroll(list(), { target: { scrollTop: top } });
    scrollTo(40);
    await user.click(topic("Life and work"));
    expect(list().scrollTop).toBe(0);
    scrollTo(90);
    await user.click(topic("Hair and eyes"));
    expect(list().scrollTop).toBe(40);
    await user.click(topic("Life and work"));
    await server.showRoom(PLAYING, ASKED);
    await server.showRoom(PLAYING, NEXT_TURN);
    expect(topic("Life and work")).toBeChecked();
    expect(list().scrollTop).toBe(90);
  });

  it("says why it was refused, until I ask again", async () => {
    const { user, server } = await open(MY_TURN);
    await user.click(question(BROWN));
    await server.reply(refused("server_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem. Try again in a moment.");
    expect(question(BROWN)).toHaveFocus();
    await user.click(question(BROWN));
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(server.actions()).toHaveLength(2);
  });

  it("is in the chat of a small screen, which starts at the topic", async () => {
    const { user } = await open(MY_TURN, { small: true });
    await user.click(button("Ask a question"));
    expect(topic("Hair and eyes")).toHaveFocus();
    expect(question(BROWN)).toBeVisible();
    await user.click(topic("Clothes"));
    await user.click(button("Close"));
    await user.click(button("Ask a question"));
    expect(topic("Clothes")).toHaveFocus();
  });

  it("is only for friends", async () => {
    await openGame();
    expect(screen.getByRole("textbox", { name: "Your question" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "Topic" })).toBeNull();
  });
});

const THEIR_TURN = play(MY_TURN, ["player", { type: "endTurn" }]);
const THEY_ASK = play(THEIR_TURN, ["rival", askReady("facialHair:yes")]);
const BEARD = "Does your character have a beard or a mustache?";

describe("answering a friend", () => {
  const answers = () => screen.getByRole("group", { name: BEARD });

  it.each<[string, PlayerAction]>([
    ["Yes", { type: "answerReady", answer: "yes" }],
    ["No", { type: "answerReady", answer: "no" }],
    ["I don't know", { type: "dontKnow" }],
  ])("only needs one button, next to the question: %s", async (name, action) => {
    const { user, server } = await open(THEY_ASK);
    const buttons = within(answers()).getAllByRole("button");
    expect(buttons.map(({ textContent }) => textContent)).toEqual(["Yes", "No", "I don't know"]);
    // For the eyes, it is only in the chat, right over them.
    expect(within(answers()).getByText(BEARD)).toHaveClass("sr-only");
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(button(name));
    await user.click(button(name));
    expect(server.actions()).toEqual([action]);
  });

  it("starts at the question, and never at one of the answers", async () => {
    const { user, server } = await open(MY_TURN);
    await user.click(button("End turn"));
    await server.showRoom(PLAYING, THEIR_TURN);
    await server.reply();
    expect(log()).toHaveFocus();
    await server.showRoom(PLAYING, THEY_ASK);
    expect(answers()).toHaveFocus();
    await user.tab();
    expect(button("Yes")).toHaveFocus();
  });

  it("is one step away on a small screen", async () => {
    const { user } = await open(THEY_ASK, { small: true });
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
    await user.click(button("Answer Koala"));
    expect(answers()).toHaveFocus();
    expect(button("Yes")).toBeVisible();
  });
});

describe("after the answer of a friend", () => {
  it.each([
    ["yes", "Yes"],
    ["no", "No"],
  ] as const)("I read it and lower cards, with nothing to accept: %s", async (answer, text) => {
    const { server } = await open(ASKED);
    await server.showRoom(PLAYING, answered(ASKED, answer));
    expect(screen.getByRole("status")).toHaveTextContent(`Koala answered "${text}". Lower the cards that don't fit.`);
    expect(button("End turn")).toHaveClass("bg-orange");
    expect(screen.queryByRole("button", { name: /accept|better|clearer/i })).toBeNull();
    expect(screen.getByRole("main")).not.toHaveTextContent(/accept|better/i);
  });

  it("goes to the board of a small screen, which also says the answer", async () => {
    const { user, server } = await open(MY_TURN, { small: true });
    await user.click(button("Ask a question"));
    await user.click(question(BROWN));
    await server.showRoom(PLAYING, ASKED);
    await server.reply();
    await server.showRoom(PLAYING, answered(ASKED, "no"));
    expect(button("Go to the board")).toHaveFocus();
    await user.click(button("Go to the board"));
    expect(screen.getByRole("status")).toHaveTextContent('Koala answered "No". Lower the cards');
    expect(button("End turn")).toHaveFocus();
  });
});

describe("reading, each person in their language", () => {
  const texts = {
    en: { question: BROWN, asks: BEARD, yes: "Yes", no: "No", dontKnow: "I don't know", answer: "Answer" },
    es: {
      question: "¿Tu personaje tiene el pelo castaño?",
      asks: "¿Tu personaje tiene barba o bigote?",
      yes: "Sí",
      no: "No",
      dontKnow: "No lo sé",
      answer: "Respuesta",
    },
    pt: {
      question: "Seu personagem tem cabelo castanho?",
      asks: "Seu personagem tem barba ou bigode?",
      yes: "Sim",
      no: "Não",
      dontKnow: "Não sei",
      answer: "Resposta",
    },
  } as const;
  const params = {};
  const chat = [
    { id: "m1", role: "player", key: "chat.question", params: { question: "hairColor:brown" } },
    { id: "m2", role: "rival", key: "chat.yes", params },
    { id: "m3", role: "rival", key: "chat.no", params },
    { id: "m4", role: "rival", key: "chat.dontKnow", params },
    { id: "m5", role: "rival", key: "chat.question", params: { question: "facialHair:yes" } },
  ] as const;

  it.each(["en", "es", "pt"] as const)("has the chat, the question to answer and the end in %s", async (language) => {
    const text = texts[language];
    // The friend created the room in another one.
    const game = { language: language === "en" ? "pt" : "en", messages: chat } as const;
    const state = play(answered(ASKED, "yes"), ["player", { type: "endTurn" }], ["rival", askReady("facialHair:yes")]);
    const { server } = await open(state, { language, game });
    for (const line of [text.question, `${text.yes}.`, `${text.no}.`, `${text.dontKnow}.`, text.asks]) {
      expect(within(log()).getByText(line)).toBeVisible();
    }
    expect(screen.getByRole("group", { name: text.asks })).toBeVisible();

    const over = play(state, ["player", { type: "dontKnow" }], ["rival", askReady("facialHair:yes")], ["player", { type: "surrender" }]);
    await server.showRoom({ state: "ended" }, over, game);
    const entries = screen.getAllByRole("listitem");
    expect(entries).toHaveLength(3);
    expect(entries[0]).toHaveTextContent(`${text.question}${text.answer}: ${text.yes}`);
    expect(entries[1]).toHaveTextContent(new RegExp(`${text.asks.replace("?", "\\?")}.*${text.dontKnow}`));
    expect(entries[2]).toHaveTextContent(text.asks);
    expect(entries[2]).not.toHaveTextContent(`${text.answer}:`);
  });

  it("is heard on a small screen while the chat is closed", async () => {
    const { server } = await open(THEIR_TURN, { small: true, language: "es" });
    await server.showRoom(PLAYING, THEY_ASK, { messages: [chat[4]] });
    const heard = screen.getAllByText(texts.es.asks).filter((element) => !element.closest("[role=log], [inert]"));
    expect(heard).toHaveLength(1);
    expect(heard[0]!.closest("[aria-live=polite]")).not.toBeNull();
  });

  it("changes in the middle of the game with the language of the page", async () => {
    const { server, i18n } = await open(NEXT_TURN, { game: { messages: chat } });
    expect(names()[1]).toBe(`${BROWN} Already asked: No`);
    await act(() => i18n.changeLanguage("es"));
    expect(topic("Pelo y ojos")).toBeChecked();
    const items = within(screen.getByRole("list", { name: "Preguntas" })).getAllByRole("button");
    expect(items[1]).toHaveAccessibleName(`${texts.es.question} Ya preguntada: No`);
    expect(within(log()).getByText(texts.es.asks)).toBeVisible();
    expect(within(log()).queryByText(BEARD)).toBeNull();
    expect(server.names()).toEqual(["watch"]);
  });
});
