import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NICKNAMES } from "@whox-that/core/shared";
import { guest } from "../session/testing";
import { ANA, button, friendGame, friendStarted, GAME, isBlocked, openApp, openGame, openRoom, ROOM, WAITING } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const CREATE = "Create the room";
const failure = (code: string) => ({ error: { code } });
const field = (name: string) => screen.getByRole("textbox", { name });
const nickname = () => screen.getByRole("combobox", { name: "Your nickname (optional)" });
const dialog = (name: string) => within(screen.getByRole("dialog", { name }));
const NEW = { language: "en", timerMinutes: null, callMode: false, nickname: null };
/** As when a link is opened in this tab. */
const openLink = (hash: string) =>
  act(async () => {
    location.hash = hash;
    await new Promise((resolve) => setTimeout(resolve));
  });

describe("creating a room", () => {
  async function openForm(options?: Parameters<typeof openApp>[0]) {
    const app = await openApp(options);
    await app.user.click(button("Play with a friend"));
    return app;
  }

  it("asks for a nickname, and then waits for the friend", async () => {
    const { user, server } = await openForm();
    await user.selectOptions(nickname(), "Dolphin");
    await user.click(button(CREATE));
    await user.click(button(CREATE));
    expect(server.asked().slice(1)).toEqual([["/api/rooms", { ...NEW, nickname: "dolphin" }]]);
    expect(isBlocked(button(CREATE))).toBe(true);
    expect(button(CREATE)).toHaveAccessibleDescription("Opening the room…");
    await server.answer(ROOM);
    await server.open();
    expect(server.socket.sent.map(({ name, data }) => [name, data])).toEqual([["watch", ROOM]]);
    await server.showRoom(WAITING);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Waiting for a friend" })).toHaveFocus();
    expect({ ...localStorage }).toEqual({ "whox-that.nickname": "dolphin" });
  });

  it("asks for the minutes of each step, and starts with none", async () => {
    const { user, server } = await openForm();
    const minutes = within(screen.getByRole("group", { name: "Minutes for each step" }));
    const options = minutes.getAllByRole("radio").map((option) => option.closest("label")!.textContent);
    expect(options).toEqual(["No limit", "1", "2", "5"]);
    expect(minutes.getByRole("radio", { name: "No limit" })).toBeChecked();
    await user.click(minutes.getByRole("radio", { name: "2" }));
    await user.click(button(CREATE));
    expect(server.asked().at(-1)).toEqual(["/api/rooms", { ...NEW, timerMinutes: 2 }]);
  });

  it("has no timer on a call, says why, and remembers the minutes for a game with turns", async () => {
    const { user, server } = await openForm();
    const text = "You talk on a call. No chat, turns or timer.";
    const withTurns = "You choose the questions from a list.";
    const minutes = () => screen.queryByRole("group", { name: "Minutes for each step" });
    expect(screen.getByRole("radio", { name: "With turns" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "5" }));
    expect(screen.getByText(withTurns)).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "On a call" }));
    expect(minutes()).toBeNull();
    expect(screen.queryByText(withTurns)).toBeNull();
    expect(screen.getByText(text)).toHaveAttribute("aria-live", "polite");
    await user.click(button(CREATE));
    expect(server.asked().at(-1)).toEqual(["/api/rooms", { ...NEW, callMode: true }]);
    await server.answer(failure("server_full"), 503);
    await user.click(screen.getByRole("radio", { name: "With turns" }));
    expect(within(minutes()!).getByRole("radio", { name: "5" })).toBeChecked();
    await user.click(button(CREATE));
    expect(server.asked().at(-1)).toEqual(["/api/rooms", { ...NEW, timerMinutes: 5 }]);
  });

  it("remembers the last nickname, until the person chooses none", async () => {
    localStorage.setItem("whox-that.nickname", "dolphin");
    const { user, server } = await openForm();
    expect(nickname()).toHaveDisplayValue("Dolphin");
    await user.selectOptions(nickname(), "Guest");
    await user.click(button(CREATE));
    expect(server.asked().at(-1)).toEqual(["/api/rooms", NEW]);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it("offers the nicknames in the language of the page, in order, and starts with none", async () => {
    // Somebody could have changed it.
    localStorage.setItem("whox-that.nickname", "Rude");
    const { user } = await openForm();
    expect(nickname()).toHaveDisplayValue("Guest");
    await user.click(button("Cancel"));
    await user.click(button("es, Español"));
    await user.click(button("Jugar con un amigo"));
    const names = within(screen.getByRole("combobox", { name: "Tu apodo (opcional)" })).getAllByRole("option");
    expect(names).toHaveLength(NICKNAMES.length + 1);
    // An accent doesn't change the order.
    expect(names.slice(0, 4).map(({ textContent }) => textContent)).toEqual(["Invitado", "Águila", "Ajolote", "Ardilla"]);
  });

  it("says any other error in the form, and not again at home", async () => {
    const { user, server } = await openForm();
    await user.click(button(CREATE));
    await server.answer(failure("server_full"), 503);
    const text = "There are too many games now. Wait some minutes.";
    expect(dialog("Play with a friend").getByText(text)).toBeVisible();
    expect(screen.getAllByText(text)).toHaveLength(1);
    await user.click(button("Cancel"));
    expect(screen.queryByText(text)).toBeNull();
    expect(button("Play with a friend")).toHaveFocus();
  });

  it.each([
    [GAME, "You have an unfinished game. If you start another one, this one ends in a draw.", "Start another one"],
    [ROOM, "You are in a room. If you go on, you leave it. If you are playing, you lose.", "Go on"],
  ])("asks before losing %j", async (returnTo, text, confirm) => {
    const { user, server } = await openForm({ me: guest(returnTo) });
    await user.click(button(CREATE));
    expect(server.asked()).toEqual(["/api/me"]);
    expect(dialog("Start a new game?").getByText(text)).toBeVisible();
    await user.click(dialog("Start a new game?").getByRole("button", { name: confirm }));
    expect(server.asked().at(-1)).toEqual(["/api/rooms", NEW]);
  });

  it("asks who the person is again when nobody could say it", async () => {
    const { user, server } = await openForm({ me: null });
    expect(button(CREATE)).toHaveAccessibleDescription("Looking for an unfinished game…");
    await user.click(button(CREATE));
    await server.fail();
    expect(dialog("Play with a friend").getByRole("alert")).toHaveTextContent("The server doesn't answer.");
    await user.click(dialog("Play with a friend").getByRole("button", { name: "Try again" }));
    expect(server.asked()).toEqual(["/api/me", "/api/me"]);
    await server.answer(guest());
    expect(isBlocked(button(CREATE))).toBe(false);
  });
});

describe("joining a room", () => {
  const code = () => field("Room code");
  const NO_ROOM = "There is no open room with this code. Check it with your friend.";

  it("takes the code from the home screen, also with small letters and spaces", async () => {
    const { user, server } = await openApp();
    expect(code()).toHaveAttribute("placeholder", "For example, 7KD2MX");
    await user.click(code());
    await user.paste(" ab2 xyz ");
    await user.click(button("Join"));
    expect(server.asked()).toEqual(["/api/me"]);
    const form = dialog("Join a room");
    expect(form.getByRole("textbox", { name: "Room code" })).toHaveValue("ab2xyz");
    await user.selectOptions(nickname(), "Dolphin");
    await user.click(form.getByRole("button", { name: "Join" }));
    expect(server.asked().at(-1)).toEqual(["/api/rooms/AB2XYZ/join", { nickname: "dolphin" }]);
    await server.answer(ROOM);
    await server.open();
    await server.showRoom({ admin: "rival" }, friendGame());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Choose your character" })).toHaveFocus();
  });

  it.each(["", "AB2XY", "AB2XY1"])("doesn't ask with %j, which no room can have", async (typed) => {
    const { user, server } = await openApp();
    if (typed) await user.type(code(), typed);
    await user.click(button("Join"));
    const text = "A code has 6 letters or numbers. Check it with your friend.";
    expect(code()).toHaveAccessibleDescription(text);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.type(code(), "A");
    expect(code()).toBeValid();
    await openLink(`room=${typed}`);
    await user.click(dialog("Join a room").getByRole("button", { name: "Join" }));
    expect(dialog("Join a room").getByRole("textbox", { name: "Room code" })).toHaveAccessibleDescription(text);
    expect(server.asked()).toEqual(["/api/me"]);
  });

  it.each([
    ["room_not_found", 404, NO_ROOM],
    ["room_full", 409, "This room is full."],
  ])("says next to the code, until it changes: %s", async (reason, status, text) => {
    const { user, server } = await openApp();
    await user.type(code(), "ab2xyz");
    await user.click(button("Join"));
    const form = dialog("Join a room");
    await user.click(form.getByRole("button", { name: "Join" }));
    await server.answer(failure(reason), status);
    expect(form.getByRole("textbox", { name: "Room code" })).toHaveAccessibleDescription(text);
    expect(form.getAllByText(text)).toHaveLength(1);
    await user.type(form.getByRole("textbox", { name: "Room code" }), "{Backspace}");
    expect(screen.queryByText(text)).toBeNull();
  });

  it("asks before losing a game, but not to go back to the same room", async () => {
    const { user, server } = await openApp({ me: guest(ROOM) });
    await openLink("room=CD3XYZ");
    await user.click(dialog("Join a room").getByRole("button", { name: "Join" }));
    expect(dialog("Start a new game?").getByText(/^You are in a room/)).toBeVisible();
    expect(server.asked()).toEqual(["/api/me"]);
    await user.click(dialog("Start a new game?").getByRole("button", { name: "Cancel" }));
    await openLink("room=ab2xyz");
    await user.click(dialog("Join a room").getByRole("button", { name: "Join" }));
    expect(server.asked().at(-1)).toEqual(["/api/rooms/AB2XYZ/join", { nickname: null }]);
  });
});

it.each([
  ["en", "Play only with somebody you know.", "Your friend only sees your nickname, your questions and your answers."],
  ["es", "Juega solo con alguien que conozcas.", "Tu amigo solo ve tu apodo, tus preguntas y tus respuestas."],
  ["pt", "Jogue só com alguém que você conhece.", "Seu amigo só vê seu apelido, suas perguntas e suas respostas."],
] as const)("both forms say to play only with somebody known and what they see, and don't ask for a language: %s", async (language, text, sees) => {
  const { user, server } = await openApp({ language });
  await user.click(button(/^(Play with a friend|Jugar con un amigo|Jogar com um amigo)$/));
  const form = () => within(screen.getByRole("dialog"));
  expect(form().getByText(text)).toBeVisible();
  const [, onCall] = form().getAllByRole("radio");
  await user.click(onCall!);
  expect(form().getByText(text)).toBeVisible();
  expect(form().queryByText(/English|Español|Português/)).toBeNull();
  await user.click(form().getByRole("button", { name: /^(Create|Crear|Criar)/ }));
  expect(server.asked().at(-1)).toEqual(["/api/rooms", { ...NEW, language, callMode: true }]);
  await user.click(form().getByRole("button", { name: /^Cancel/ }));
  await openLink("room=AB2XYZ");
  expect(form().getByText(text)).toBeVisible();
  expect(form().getByText(new RegExp(sees))).toBeVisible();
});

describe("a link to a room", () => {
  it("opens the form with the code, once, and never joins by itself", async () => {
    history.replaceState(null, "", "/play/?a=1#room=7kd2mx");
    const { server, unmount } = await openApp();
    expect(dialog("Join a room").getByRole("textbox", { name: "Room code" })).toHaveValue("7kd2mx");
    expect(`${location.pathname}${location.search}${location.hash}`).toBe("/play/?a=1");
    expect(server.asked()).toEqual(["/api/me"]);
    unmount();
    await openApp();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("also works in the middle of a game, which goes on until the person joins", async () => {
    const { user, server } = await openGame();
    await user.type(field("Your question"), "Is it old?");
    await openLink("room=AB2XYZ");
    expect(location.hash).toBe("");
    await user.click(button("Cancel"));
    expect(field("Your question")).toHaveValue("Is it old?");
    await openLink("room=AB2XYZ");
    await user.click(dialog("Join a room").getByRole("button", { name: "Join" }));
    await user.click(button("Start another one"));
    await server.answer(failure("room_full"), 409);
    expect(dialog("Join a room").getByText("This room is full.")).toBeVisible();
    expect(server.names()).toEqual(["watch"]);
    await user.click(dialog("Join a room").getByRole("button", { name: "Join" }));
    await user.click(button("Start another one"));
    await server.answer(ROOM);
    expect(screen.queryByRole("dialog")).toBeNull();
    await server.showRoom({ admin: "rival" }, friendGame(), { id: "game-1" });
    expect(screen.getByRole("heading", { name: "Choose your character" })).toBeVisible();
  });

  it("says nothing about the room where the person already is", async () => {
    await openRoom({}, friendStarted());
    await openLink("room=ab2xyz");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(location.hash).toBe("");
  });

  it("works where a game ended, also after its room closed", async () => {
    const { server } = await openRoom({}, friendStarted());
    await server.close("room_closed");
    await openLink("room=CD3XYZ");
    expect(dialog("Join a room").getByRole("textbox", { name: "Room code" })).toHaveValue("CD3XYZ");
  });
});

describe("the waiting room", () => {
  const LINK = "http://localhost:3000/#room=AB2XYZ";
  const waiting = () => screen.getByRole("heading", { name: "Waiting for a friend" });

  it("shows the code and the settings, and copies the link", async () => {
    const { user } = await openRoom({ ...WAITING, settings: { language: "es", timerMinutes: null, callMode: false } });
    expect(screen.getByText("AB2XYZ")).toBeVisible();
    // A screen reader says each letter.
    expect(screen.getByText("A B 2 X Y Z")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Time for each step: No limit");
    expect(screen.getByRole("main")).not.toHaveTextContent(/language|Español/i);
    await user.click(button("Copy the link"));
    expect(await navigator.clipboard.readText()).toBe(LINK);
    expect(screen.getAllByRole("status").at(-1)).toHaveTextContent("The link was copied.");
    expect(button("Copy the link")).toHaveFocus();
  });

  it.each([
    ["a timer", { timerMinutes: 1, callMode: false }, "Time for each step: 1 minute", "You talk on a call."],
    ["a call", { timerMinutes: null, callMode: true }, "You talk on a call. No chat, turns or timer.", "Time for each step"],
  ] as const)("shows the settings of a room with %s", async (_, settings, text, other) => {
    await openRoom({ ...WAITING, settings: { language: "en", ...settings } });
    expect(screen.getByRole("main")).toHaveTextContent(text);
    expect(screen.getByRole("main")).not.toHaveTextContent(other);
  });

  it.each([
    ["refuses", { writeText: () => Promise.reject(new Error("No")) }],
    ["can't", undefined],
  ])("shows the link when the browser %s to copy it", async (_, clipboard) => {
    const { user } = await openRoom(WAITING);
    vi.spyOn(navigator, "clipboard", "get").mockReturnValue(clipboard as unknown as Clipboard);
    await user.click(button("Copy the link"));
    expect(field("Your browser can't copy it. Copy this link:")).toHaveValue(LINK);
    vi.restoreAllMocks();
  });

  it("says who left", async () => {
    const { server } = await openRoom({ rival: ANA }, friendGame());
    await server.showRoom(WAITING);
    await waitFor(() => expect(waiting()).toHaveFocus());
    expect(screen.getByText("Koala left the room.")).toBeVisible();
    await server.showRoom({ admin: "player" }, friendGame(), { id: "game-1" });
    expect(screen.getByRole("heading", { name: "Choose your character" })).toBeVisible();
  });

  it("is left with a message, or without one if there is no connection", async () => {
    const { user, server } = await openRoom(WAITING);
    await user.click(button("Leave the room"));
    expect(server.socket.sent.at(-1)).toMatchObject({ name: "leave", data: {} });
    expect(isBlocked(button("Leave the room"))).toBe(true);
    await server.reply({ ok: false, error: { code: "server_error" } });
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem. Try again in a moment.");
    await server.lose();
    await user.click(button("Leave the room"));
    expect(server.names()).toEqual(["watch", "leave"]);
    await server.answer(guest(ROOM));
    expect(button("Go back to the room")).toHaveAccessibleDescription("You are still in a room.");
    expect(button("Go back to the room")).toHaveClass("bg-orange");
  });

  it.each(["room_closed", "room_not_found"])("says that it closed: %s", async (reason) => {
    const { user, server } = await openRoom(WAITING);
    if (reason === "room_closed") await server.close(reason);
    else {
      await server.lose();
      await server.open();
      await server.reply({ ok: false, error: { code: reason } });
    }
    expect(screen.getByRole("heading", { name: "The room has closed" })).toHaveFocus();
    await user.click(button("Home"));
    expect(server.asked()).toEqual(["/api/me", "/api/me"]);
  });
});
