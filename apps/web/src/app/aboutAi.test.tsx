import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { play } from "@whox-that/core/rival/testing";
import { guest } from "../session/testing";
import { button, GAME, HIDDEN, openApp, openGame, ROOM, started } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const AI = "Play against the AI";
const SIMPLE = "Play against the simple rival";
const GO_ON = "I understand, let's play";
const WRITING = "What happens with what you write";
const asksFor = (opponent: string, language = "en") => ["/api/games", { opponent, language }];
const aboutAi = () => screen.queryByRole("dialog", { name: "Before you play against the AI" });
const inIt = (name: string) => within(aboutAi()!).getByRole("button", { name });

describe("before the first game against the AI", () => {
  it.each([
    [
      "en",
      AI,
      "Before you play against the AI",
      [
        "This rival is an AI made by OpenAI. OpenAI receives what you write.",
        "Don't write personal data, such as your full name, your phone number or where you live.",
        "If you are under 18, ask your parents first.",
      ],
      [WRITING, "Cancel", SIMPLE, GO_ON],
    ],
    [
      "es",
      "Jugar contra la IA",
      "Antes de jugar contra la IA",
      [
        "Este rival es una IA hecha por OpenAI. OpenAI recibe lo que escribes.",
        "No escribas datos personales, como tu nombre completo, tu teléfono o dónde vives.",
        "Si tienes menos de 18 años, primero pide permiso a tus papás.",
      ],
      ["Qué pasa con lo que escribes", "Cancelar", "Jugar contra el rival sencillo", "Entendido, ¡a jugar!"],
    ],
    [
      "pt",
      "Jogar contra a IA",
      "Antes de jogar contra a IA",
      [
        "Este rival é uma IA feita pela OpenAI. A OpenAI recebe o que você escreve.",
        "Não escreva dados pessoais, como seu nome completo, seu telefone ou onde você mora.",
        "Se você tem menos de 18 anos, primeiro peça permissão aos seus pais.",
      ],
      ["O que acontece com o que você escreve", "Cancelar", "Jogar contra o rival simples", "Entendi, vamos jogar!"],
    ],
  ] as const)("says who receives what they write, and starts nothing: %s", async (language, ai, title, texts, buttons) => {
    const { user, server } = await openApp({ language });
    await user.click(button(ai));

    const dialog = within(screen.getByRole("dialog", { name: title }));
    for (const text of texts) expect(dialog.getByText(text)).toBeVisible();
    expect(dialog.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(buttons);
    // On a small screen, the focus on the first one would hide the start of the text.
    expect(dialog.getByRole("button", { name: buttons[1] })).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me"]);

    await user.click(dialog.getByRole("button", { name: buttons[3] }));
    expect(server.asked().at(-1)).toEqual(asksFor("ai", language));
  });

  it("is only read once in this browser", async () => {
    const first = await openApp();
    await first.user.click(button(AI));
    await first.user.click(inIt(GO_ON));
    expect(aboutAi()).toBeNull();
    expect(button(AI)).toHaveFocus();
    expect(first.server.asked()).toEqual(["/api/me", asksFor("ai")]);
    expect({ ...localStorage }).toEqual({ "whox-that.about-ai": "read" });
    first.unmount();

    const { user, server } = await openApp();
    await user.click(button(AI));
    expect(aboutAi()).toBeNull();
    expect(server.asked().at(-1)).toEqual(asksFor("ai"));
  });

  it("can be the simple rival instead, and then it is read the next time", async () => {
    const { user, server } = await openApp();
    await user.click(button(AI));
    await user.click(inIt(SIMPLE));
    expect(aboutAi()).toBeNull();
    expect(server.asked()).toEqual(["/api/me", asksFor("simple")]);
    await server.answer({ error: { code: "server_full" } }, 503);
    await user.click(button(AI));
    expect(aboutAi()).toBeVisible();
    expect(server.asked()).toHaveLength(2);
  });

  it.each([
    ["Cancel", "{Enter}"],
    ["Escape", "{Escape}"],
  ])("can be closed with %s, and nothing starts", async (name, key) => {
    const { user, server } = await openApp();
    for (let times = 0; times < 2; times++) {
      button(AI).focus();
      await user.keyboard("{Enter}");
      if (name === "Cancel") inIt(name).focus();
      await user.keyboard(key);
      expect(aboutAi()).toBeNull();
      expect(button(AI)).toHaveFocus();
    }
    expect(server.asked()).toEqual(["/api/me"]);
    expect({ ...localStorage }).toEqual({});
  });

  it("opens what happens with what they write, and comes back", async () => {
    const { user, server } = await openApp();
    await user.click(button(AI));
    await user.click(inIt(WRITING));
    const writing = screen.getByRole("dialog", { name: WRITING });
    expect(writing).toHaveTextContent("OpenAI also receives a code");
    await user.click(within(writing).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: WRITING })).toBeNull();
    expect(aboutAi()).toBeVisible();
    expect(inIt(WRITING)).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me"]);
  });

  it("is shown again when the browser can't remember it, and the game starts", async () => {
    const no = () => {
      throw new Error("The storage is blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(no);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(no);
    const { user, server } = await openApp();
    for (let times = 1; times <= 2; times++) {
      await user.click(button(AI));
      await user.click(inIt(GO_ON));
      expect(server.asked()).toHaveLength(1 + times);
      expect(server.asked().at(-1)).toEqual(asksFor("ai"));
      await server.answer({ error: { code: "server_full" } }, 503);
    }
  });
});

describe("with something unfinished", () => {
  const replacing = () => screen.queryByRole("dialog", { name: "Start a new game?" });

  it.each([
    ["a game", GAME, GO_ON, "ai", "Start another one"],
    ["a room", ROOM, GO_ON, "ai", "Go on"],
    ["a game, and the simple rival instead", GAME, SIMPLE, "simple", "Start another one"],
  ])("comes before the question about losing it: %s", async (_what, place, choice, opponent, confirm) => {
    const { user, server } = await openApp({ me: guest(place) });
    await user.click(button(AI));
    expect(replacing()).toBeNull();
    await user.click(inIt(choice));
    expect(aboutAi()).toBeNull();
    expect(replacing()).toBeVisible();
    await user.click(button("Cancel"));
    expect(button(AI)).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me"]);

    await user.click(button(AI));
    if (opponent === "simple") await user.click(inIt(choice));
    // Already read.
    else expect(aboutAi()).toBeNull();
    await user.click(button(confirm));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(server.asked()).toEqual(["/api/me", asksFor(opponent)]);
  });

  it("isn't shown to go back to a game, because it was read before that game", async () => {
    await openGame(started(), { rival: { type: "ai", hasStopped: false, isResting: false } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your game against the AI");
  });
});

it("goes away when the person opens the link of a room", async () => {
  const { user, server } = await openApp();
  await user.click(button(AI));
  await act(async () => {
    location.hash = "#room=AB2XYZ";
    await new Promise((resolve) => addEventListener("hashchange", () => resolve(null), { once: true }));
  });
  expect(aboutAi()).toBeNull();
  expect(screen.getByRole("dialog", { name: "Join a room" })).toBeVisible();
  expect(server.asked()).toEqual(["/api/me"]);
});

describe("playing again", () => {
  const ENDED = play(started(), ["player", { type: "guess", character: HIDDEN.id }]);

  it("asks it too, and closing it leaves the person at the end of their game", async () => {
    const { user, server } = await openGame(ENDED, { rival: { type: "simple" }, hasAiAnswers: true });
    await user.click(button("Play again"));
    expect(server.asked()).toEqual(["/api/me"]);
    await user.click(inIt("Cancel"));
    expect(screen.getByRole("heading", { name: "You win" })).toBeVisible();
    expect(button("Play again")).toHaveFocus();
    await user.click(button("Play again"));
    await user.click(inIt(GO_ON));
    const [path, body] = asksFor("ai") as [string, object];
    expect(server.asked()).toEqual(["/api/me", [path, { ...body, previousGameId: "game-1" }]]);
  });
});

it("isn't for the simple rival or for a friend, who send nothing to OpenAI", async () => {
  const { user, server } = await openApp();
  await user.click(button("Play with a friend"));
  expect(aboutAi()).toBeNull();
  await user.click(button("Cancel"));
  await user.click(button(SIMPLE));
  expect(aboutAi()).toBeNull();
  expect(server.asked().at(-1)).toEqual(asksFor("simple"));
});
