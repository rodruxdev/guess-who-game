import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoomMessage } from "@whox-that/core/protocol";
import { type GameState, viewFor } from "@whox-that/core/game";
import { play } from "@whox-that/core/rival/testing";
import { guest } from "../session/testing";
import { ANA, button, friendGame, friendStarted, HIDDEN, isBlocked, MINE, openRoom, person, refused, ROOM } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const ENDED = { state: "ended", closesAt: 30 * 60_000 } as const;
const START = friendStarted();
const WON = play(START, ["player", { type: "guess", character: HIDDEN.id }]);
const ME = person(null, { hasChosen: true });
const asks = { wantsRematch: true };
const left: Partial<RoomMessage> = { ...ENDED, rival: null };
/** The game that comes after this one. */
const next = (rival: RoomMessage["rival"] = ANA) => ({ state: "choosing", gameId: "game-2", rival }) as const;

const status = () => screen.getAllByRole("status")[0];
const again = () => screen.queryByRole("button", { name: "Play again" });
const ending = () => screen.queryByRole("heading", { name: "You win" });
const choosing = () => screen.queryByRole("heading", { name: "Choose your character" });
const openEnding = (room: Partial<RoomMessage> = {}, state: GameState = WON) => openRoom({ ...ENDED, ...room }, state);

describe("the end with a friend", () => {
  const theyGuess = play(START, ["player", { type: "endTurn" }], ["rival", { type: "guess", character: MINE.id }]);
  const claimed = (winner: "player" | "rival"): GameState => ({ ...WON, result: { winner, reason: "claimed" } });
  /** The one who loses missed two turns, instead of going away. */
  function idle(winner: "player" | "rival"): GameState {
    const { sides, ...state } = claimed(winner);
    const loser = winner === "player" ? "rival" : "player";
    return { ...state, sides: { ...sides, [loser]: { ...sides[loser], missedTurns: 2 } } };
  }
  const unknown: GameState = { ...WON, result: { winner: null, reason: "unknown_answers" } };

  it.each<[string, GameState, string, string]>([
    ["I guess", WON, "You win", "You found Koala's character."],
    ["Koala guesses", theyGuess, "You lose", "Koala found your character first."],
    ["Koala gives up", play(START, ["rival", { type: "surrender" }]), "You win", "Koala gave up."],
    ["I give up", play(START, ["player", { type: "surrender" }]), "You lose", "You gave up."],
    ["I claim it", claimed("player"), "You win", "Koala was away, and you claimed the win."],
    ["Koala claims it", claimed("rival"), "You lose", "You were away, and Koala claimed the win."],
    ["I claim it, and Koala was there", idle("player"), "You win", "Koala didn't play in time, so you claimed the win."],
    ["Koala claims it, and I was there", idle("rival"), "You lose", "You didn't play in time, so Koala claimed the win."],
    ["Koala didn't know", unknown, "It's a draw", 'Koala answered "I don\'t know" 10 times.'],
  ])("says why, with the name: %s", async (_, state, title, why) => {
    await openEnding({}, state);
    expect(screen.getByRole("heading", { name: title })).toBeVisible();
    expect(screen.getByText(why)).toBeVisible();
    expect(screen.getByRole("figure", { name: "Koala's character" })).toHaveTextContent(HIDDEN.name);
    expect(screen.getByRole("main")).not.toHaveTextContent(/rival/i);
    expect(viewFor(state, "player").other.secret).toBe(HIDDEN.id);
  });

  it("asks for another game once, waits for the friend, and both choose again", async () => {
    const { user, server } = await openEnding();
    expect(status()).toBeEmptyDOMElement();
    await user.click(again()!);
    await user.click(again()!);
    expect(server.names()).toEqual(["watch", "rematch"]);
    await server.reply();
    await server.showRoom({ ...ENDED, player: { ...ME, ...asks } }, WON);
    expect(status()).toHaveTextContent("Waiting for Koala.");
    expect(status()).toHaveFocus();
    expect(again()).toBeNull();
    await server.showRoom(next(), friendGame());
    expect(choosing()).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me"]);
  });

  it("accepts the one of the friend, also when the game comes before the reply", async () => {
    const { user, server } = await openEnding({ rival: { ...ANA, ...asks } });
    expect(status()).toHaveTextContent("Koala wants to play again.");
    await user.click(again()!);
    await server.showRoom(next(), friendGame());
    expect(choosing()).toBeVisible();
  });

  it("goes on with the next game after a reload, because they had already asked for it", async () => {
    const { server } = await openEnding({ player: { ...ME, ...asks } });
    await server.showRoom(next(), friendGame());
    expect(choosing()).toBeVisible();
  });

  it("says when the friend goes away and comes back, and when the room closes", async () => {
    const { server } = await openEnding();
    const closing = screen.getByText("The room closes in 30 minutes.");
    expect(closing.closest("[aria-live], [role=status]")).toBeNull();
    await server.showRoom({ ...ENDED, rival: { ...ANA, connected: false } }, WON);
    expect(status()).toHaveTextContent("Koala is away.");
    await server.showRoom({ ...ENDED, sentAt: 29.5 * 60_000 }, WON);
    expect(status()).toHaveTextContent("Koala is back.");
    expect(screen.getByText("The room closes in 1 minute.")).toBeVisible();
  });

  it("doesn't say that the friend is back if that was during the game", async () => {
    const { server } = await openRoom({ state: "playing" }, START);
    await server.showRoom({ state: "playing", rival: { ...ANA, connected: false } }, START);
    await server.showRoom({ state: "playing" }, START);
    expect(screen.getByRole("log")).toHaveTextContent("Koala is back.");
    await server.showRoom(ENDED, WON);
    expect(ending()).toBeVisible();
    expect(status()).toBeEmptyDOMElement();
  });
});

describe("a friend who leaves after the end", () => {
  it("keeps their name on the screen, and somebody else can come with the link", async () => {
    const { user, server } = await openEnding();
    await server.showRoom(left, WON);
    expect(status()).toHaveTextContent("Koala left the room.");
    expect(screen.getByText("You found Koala's character.")).toBeVisible();
    expect(again()).toBeNull();
    await user.click(button("Copy the link"));
    expect(await navigator.clipboard.readText()).toMatch(/#room=AB2XYZ$/);
  });

  it.each([
    ["nobody had asked for another game", ME],
    ["the person had asked for another game", { ...ME, ...asks }],
  ])("doesn't lose the final screen when somebody joins, and %s", async (_, player) => {
    const { user, server } = await openEnding({ player });
    await server.showRoom({ ...left, player }, WON);
    await server.showRoom(next(person("lynx")), friendGame());
    expect(ending()).toBeVisible();
    expect(status()).toHaveTextContent("Lynx joined.");
    expect(screen.getByText("You found Koala's character.")).toBeVisible();
    expect(screen.queryByText(/The room closes/)).toBeNull();
    await user.click(button("Go on"));
    expect(choosing()).toHaveFocus();
    expect(screen.getByRole("main")).toHaveTextContent("Lynx will try to guess who it is.");
  });

  it("says that the new one left too, and then waits for another", async () => {
    const { server } = await openEnding();
    await server.showRoom(left, WON);
    await server.showRoom(next(person("lynx")), friendGame());
    await server.showRoom({ state: "waiting", gameId: null, rival: null });
    expect(ending()).toBeVisible();
    expect(status()).toHaveTextContent("Lynx left the room.");
    expect(button("Copy the link")).toBeVisible();
    await server.showRoom({ ...next(person("panda")), gameId: "game-3" }, friendGame());
    expect(status()).toHaveTextContent("Panda joined.");
  });

  it("is told when the rematch arrives too late", async () => {
    const { user, server } = await openEnding();
    await user.click(again()!);
    await server.reply(refused("not_available"));
    expect(screen.getByRole("alert")).toHaveTextContent("That isn't possible now.");
    expect(isBlocked(again()!)).toBe(false);
    await server.showRoom(left, WON);
    expect(screen.queryByRole("alert")).toBeNull();
    await server.showRoom(next(person("lynx")), friendGame());
    expect(ending()).toBeVisible();
  });
});

describe("going home from the final screen", () => {
  it("leaves the room, so the friend doesn't wait", async () => {
    const { user, server } = await openEnding();
    await user.click(button("Home"));
    expect(server.names()).toEqual(["watch", "leave"]);
    expect(isBlocked(button("Home"))).toBe(true);
    await server.reply();
    expect(screen.getByRole("heading", { name: "Whox that?" })).toHaveFocus();
    expect(server.socket.active).toBe(false);
  });

  it.each([
    ["room_closed", "The room has closed"],
    ["opened_elsewhere", "You opened the game in another place"],
  ])("still works after the room is gone, and only a line says it: %s", async (reason, text) => {
    const { user, server } = await openEnding();
    await server.close(reason);
    expect(ending()).toBeVisible();
    expect(status()).toHaveTextContent(text);
    expect(again()).toBeNull();
    expect(screen.queryByText(/The room closes/)).toBeNull();
    await user.click(button("Home"));
    expect(server.names()).toEqual(["watch"]);
    await server.answer(guest());
    expect(screen.queryByRole("button", { name: "Go back to the room" })).toBeNull();
  });

  it("is possible without a connection, and then the room waits", async () => {
    const { user, server } = await openRoom(ENDED, WON, { small: true });
    await server.lose();
    // The board, with its own line, isn't on a small screen.
    expect(within(screen.getByRole("main")).getByText("There is no connection. Trying again…")).toBeVisible();
    expect(isBlocked(again()!)).toBe(true);
    await user.click(button("Home"));
    await server.answer(guest(ROOM));
    expect(button("Go back to the room")).toBeVisible();
  });
});
