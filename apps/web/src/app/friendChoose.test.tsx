import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoomMessage } from "@whox-that/core/protocol";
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
  openRoom,
  others,
  person,
  refused,
  WAITING,
} from "./testing";

afterEach(() => vi.unstubAllGlobals());

const NOBODY = friendGame();
const ONLY_ME = play(NOBODY, ["player", { type: "choose", character: MINE.id }]);
const ONLY_ANA = play(NOBODY, ["rival", { type: "choose", character: HIDDEN.id }]);
const BOTH = bothChose();
const CHOSEN = { hasChosen: true };
const ME = person(null);
const AWAY = { ...ANA, connected: false };

const status = () => screen.getByRole("status");
const startButton = () => screen.queryByRole("button", { name: "Start the game" });
const room = (admin: "player" | "rival", player: object, rival: object, more: Partial<RoomMessage> = {}) => ({
  admin,
  player: { ...ME, ...player },
  rival: { ...ANA, ...rival },
  ...more,
});

describe("choosing with a friend", () => {
  it.each(["player", "rival"] as const)("sends the choice, and then waits for the friend, when the admin is the %s", async (admin) => {
    const { user, server } = await openRoom(room(admin, {}, {}), NOBODY);
    expect(screen.getByRole("heading", { name: "Choose your character" })).toHaveFocus();
    expect(screen.getByRole("main")).toHaveTextContent("Koala will try to guess who it is. You can't change it later.");
    expect(status()).toBeEmptyDOMElement();
    await user.click(await card(MINE.name));
    await user.click(button("Play with this character"));
    expect(server.actions()).toEqual([{ type: "choose", character: MINE.id }]);
    await server.reply();
    await server.showRoom(room(admin, CHOSEN, {}), ONLY_ME);
    expect(status()).toHaveTextContent("Koala is choosing.");
    expect(startButton()).toBeNull();
    // Nothing offers to choose again.
    expect(screen.queryByRole("button", { name: "Play with this character" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Choose for me" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Your character" })).toHaveFocus();
    expect(within(screen.getByRole("main")).getByText(MINE.name)).toBeVisible();
    expect(isBlocked(await card(others[0]!.name))).toBe(true);
    await user.click(await card(others[0]!.name));
    expect(await card(MINE.name)).toHaveAttribute("aria-current", "true");
    expect(server.actions()).toHaveLength(1);
  });

  it.each([
    ["a timer", { timerMinutes: 5, callMode: false }, "Time for each step: 5 minutes"],
    ["a call", { timerMinutes: null, callMode: true }, "You talk on a call. No chat, turns or timer."],
  ] as const)("shows the settings to who has joined, before and after choosing: %s", async (_, settings, text) => {
    const more = { settings: { language: "pt", ...settings } } as const;
    const { server } = await openRoom(room("rival", {}, {}, more), NOBODY);
    expect(screen.getByRole("main")).toHaveTextContent(text);
    expect(screen.getByRole("main")).not.toHaveTextContent(/language|Português/i);
    await server.showRoom(room("rival", CHOSEN, {}, more), ONLY_ME);
    expect(screen.getByRole("main")).toHaveTextContent(text);
  });

  it("lets the admin start once when both are ready", async () => {
    const { user, server } = await openRoom(room("player", CHOSEN, CHOSEN), BOTH);
    expect(status()).toHaveTextContent("Both are ready.");
    await user.click(startButton()!);
    await user.click(startButton()!);
    expect(server.names()).toEqual(["watch", "start"]);
    await server.showRoom(room("player", CHOSEN, CHOSEN, { state: "playing" }), friendStarted());
    await server.reply();
    expect(screen.getByRole("heading", { name: "Your game with Koala" })).toHaveFocus();
  });

  it("tells the other one to wait for the admin", async () => {
    await openRoom(room("rival", CHOSEN, CHOSEN), BOTH);
    expect(status()).toHaveTextContent("Koala has to start the game.");
    expect(startButton()).toBeNull();
  });

  it("can't start while the friend is away, and says when they are back", async () => {
    const { user, server } = await openRoom(room("player", CHOSEN, CHOSEN), BOTH);
    await server.showRoom(room("player", CHOSEN, { ...CHOSEN, connected: false }), BOTH);
    const text = "Koala is away. The game starts when Koala is back.";
    expect(status()).toHaveTextContent(text);
    expect(startButton()).toBeDisabled();
    expect(startButton()).toHaveAccessibleDescription(text);
    await user.click(startButton()!);
    expect(server.names()).toEqual(["watch"]);
    await server.showRoom(room("player", CHOSEN, CHOSEN), BOTH);
    expect(status()).toHaveTextContent("Koala is back. Both are ready.");
    expect(startButton()).toBeEnabled();
  });

  it("also says that the friend is away before choosing", async () => {
    await openRoom(room("rival", {}, AWAY), ONLY_ANA);
    expect(status()).toHaveTextContent("Koala is away. The game starts when Koala is back.");
    expect(button("Choose for me")).toBeVisible();
  });

  it("counts until the other one runs the room, out of what a screen reader reads by itself", async () => {
    const { server } = await openRoom(room("rival", CHOSEN, { ...CHOSEN, connected: false }, { adminChangeAt: 92_000 }), BOTH);
    const countdown = screen.getByText("If Koala doesn't come back in 1:32, you will be the one who starts the game.");
    expect(countdown.closest("[aria-live], [role=status]")).toBeNull();
    // The admin is the person who waits.
    await server.showRoom(room("player", CHOSEN, { ...CHOSEN, connected: false }), BOTH);
    expect(screen.queryByText(/If Koala doesn't come back/)).toBeNull();
    expect(startButton()).toBeDisabled();
  });

  it("doesn't show the admin when Koala will run the room", async () => {
    await openRoom(room("player", CHOSEN, CHOSEN, { adminChangeAt: 92_000 }), BOTH);
    expect(screen.queryByText(/come back/)).toBeNull();
  });

  it("says who has joined, and that they are coming until they connect", async () => {
    const { server } = await openRoom(WAITING);
    await server.showRoom(room("player", {}, { connected: false }), NOBODY);
    expect(status()).toHaveTextContent("Koala joined. Waiting for Koala.");
    await server.showRoom(room("player", {}, {}), NOBODY);
    expect(status()).toHaveTextContent(/^Koala joined\.$/);
    await server.showRoom(room("player", CHOSEN, {}), ONLY_ME);
    expect(status()).toHaveTextContent(/^Koala is choosing\.$/);
  });

  it("goes back to the waiting room when the friend leaves, and starts again with other cards", async () => {
    const { server } = await openRoom(room("rival", CHOSEN, {}), ONLY_ME);
    await server.showRoom(WAITING);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Waiting for a friend" })).toHaveFocus());
    expect(screen.getByText("Koala left the room.")).toBeVisible();
    await server.showRoom({ ...room("player", {}, { name: "lynx" }), gameId: "game-2" }, NOBODY);
    expect(status()).toHaveTextContent("Lynx joined.");
    expect(button("Play with this character")).toBeDisabled();
  });

  it("can leave the room, which the friend must know", async () => {
    const { user, server } = await openRoom(room("rival", {}, {}), NOBODY);
    await user.click(button("Leave the room"));
    expect(server.names()).toEqual(["watch", "leave"]);
    expect(isBlocked(button("Leave the room"))).toBe(true);
    await server.reply();
    expect(screen.getByRole("heading", { name: "Whox that?" })).toHaveFocus();
  });
});

describe("two people at the same moment", () => {
  it.each([
    ["not_admin", "Only the person who runs the room can start the game."],
    ["not_available", "That isn't possible now."],
  ])("says why the game didn't start, until the next room shows it: %s", async (code, text) => {
    const { user, server } = await openRoom(room("player", CHOSEN, CHOSEN), BOTH);
    await user.click(startButton()!);
    await server.reply(refused(code));
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(isBlocked(startButton()!)).toBe(false);
    await server.showRoom(room("rival", CHOSEN, CHOSEN), BOTH);
    expect(screen.queryByText(text)).toBeNull();
    expect(status()).toHaveTextContent("Koala has to start the game.");
  });

  it("doesn't take an old error to the game", async () => {
    const { user, server } = await openRoom(room("player", CHOSEN, CHOSEN), BOTH);
    await user.click(startButton()!);
    await server.reply(refused("server_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem.");
    await server.showRoom(room("rival", CHOSEN, CHOSEN, { state: "playing" }), friendStarted());
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });
});
