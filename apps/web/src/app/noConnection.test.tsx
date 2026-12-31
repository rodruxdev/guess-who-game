import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { play } from "@whox-that/core/rival/testing";
import { button, card, GAME, HIDDEN, isBlocked, openGame, others, positionOf, refused, started } from "./testing";
import { NOTICE_ID } from "./ui/SendButton";

afterEach(() => vi.unstubAllGlobals());

const LINE = "There is no connection. Trying again…";
const notice = () => document.getElementById(NOTICE_ID)!;
/** The copies for the eyes are hidden from screen readers. */
const isSeen = () => screen.queryAllByText(LINE).some((line) => line !== notice());
const field = () => screen.getByRole("textbox", { name: "Your question" });

describe("without a connection", () => {
  it("nothing can be sent and the reason is in words, but the person can go on writing", async () => {
    const { user, server } = await openGame();
    await user.type(field(), "Is it");
    await server.lose();
    expect(field()).toHaveFocus();
    expect(isSeen()).toBe(true);
    for (const name of ["End turn", "Send"]) {
      expect(isBlocked(button(name))).toBe(true);
      expect(button(name)).toHaveAccessibleDescription(LINE);
      await user.click(button(name));
    }
    await user.type(field(), " bald?{Enter}");
    const other = others[0]!.name;
    await user.click(await card(other));
    expect(isBlocked(await card(other))).toBe(true);
    expect(server.actions()).toEqual([]);

    await server.open();
    expect(server.names()).toEqual(["watch", "watch"]);
    expect(isBlocked(button("End turn"))).toBe(true);
    await server.reply();
    expect(isSeen()).toBe(false);
    expect(isBlocked(button("End turn"))).toBe(false);
    expect(field()).toHaveValue("Is it bald?");
    await user.type(field(), "{Enter}");
    expect(server.actions()).toEqual([{ type: "ask", text: "Is it bald?" }]);
  });

  it("a card without a reply stays, and then goes back if the server doesn't have it", async () => {
    const { user, server } = await openGame();
    const [had, lost] = [others[0]!, others[1]!];
    await user.click(await card(had.name));
    await user.click(await card(lost.name));
    await server.lose();
    await server.open();
    for (const { name } of [had, lost]) expect(await card(name)).toHaveAccessibleName(`${name}, down`);
    const position = positionOf(started(), had.id);
    await server.show(play(started(), ["player", { type: "setCard", position, down: true }]));
    await server.reply();
    expect(await card(had.name)).toHaveAccessibleName(`${had.name}, down`);
    expect(await card(lost.name)).toHaveAccessibleName(`${lost.name}, up`);
    expect(screen.getByText(/ again\.$/)).toHaveTextContent(`${lost.name} is up again.`);
  });

  it("a screen reader hears it once", async () => {
    const { server } = await openGame();
    expect(notice()).toHaveAttribute("aria-live", "polite");
    const changes = vi.fn();
    const observer = new MutationObserver(changes);
    observer.observe(notice(), { childList: true, characterData: true, subtree: true });
    await server.lose();
    expect(notice()).toHaveTextContent(LINE);
    act(() => server.socket.receive("connect_error"));
    await server.open();
    await server.lose();
    expect(changes).toHaveBeenCalledTimes(1);
    for (const line of screen.getAllByText(LINE)) if (line !== notice()) expect(line).toHaveAttribute("aria-hidden");
  });

  it("a dialog that was open says it too, and only what sends something waits", async () => {
    const { user, server } = await openGame();
    await user.click(button("Make a guess"));
    await user.click(screen.getByRole("radio", { name: new RegExp(others[0]!.name) }));
    await server.lose();
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(LINE)).toBeVisible();
    expect(isBlocked(dialog.getByRole("button", { name: `Guess ${others[0]!.name}` }))).toBe(true);
    await user.click(button("Cancel"));
    await user.click(button("Leave"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    expect(screen.getByRole("textbox", { name: "Room code" })).toBeVisible();
  });

  it("is also said over the chat of a small screen", async () => {
    const { user, server } = await openGame(started(), { small: true });
    await server.lose();
    await user.click(button("Ask a question"));
    const chat = within(screen.getByRole("region", { name: "Chat" }));
    expect(chat.getByText(LINE)).toBeInTheDocument();
  });

  it("an action without an answer says it, until the game shows that it was done", async () => {
    const { user, server } = await openGame();
    await user.click(button("End turn"));
    await server.lose();
    const text = "The server doesn't answer. Check your connection.";
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    await server.open();
    await server.reply();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    await server.show(started("rival"));
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("the final screen stays, because it needs nothing else", async () => {
    const { server } = await openGame(play(started(), ["player", { type: "guess", character: HIDDEN.id }]));
    await server.lose();
    await server.open();
    await server.reply(refused("game_not_found"));
    expect(screen.getByRole("heading", { name: "You win" })).toBeVisible();
    expect(isBlocked(button("Play again"))).toBe(false);
  });
});

describe("a game that can't go on here", () => {
  const expectPage = async (title: string, text: string) => {
    const heading = screen.getByRole("heading", { level: 1, name: title });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole("main")).toHaveTextContent(text);
    expect(screen.queryByRole("log")).toBeNull();
  };

  it("because it was opened in another place, only comes back when the person asks", async () => {
    const { user, server } = await openGame();
    await server.close("opened_elsewhere");
    await expectPage("You opened the game in another place", "If you play here, the other one stops.");
    expect(server.socket.active).toBe(false);
    await user.click(button("Play here"));
    await server.open();
    expect(server.socket.sent.map(({ data }) => data)).toEqual([GAME, GAME]);
    await server.reply();
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
  });

  it.each(["the server says so", "it isn't there any more"])("because it was lost, goes home: %s", async (when) => {
    const { user, server } = await openGame();
    if (when === "the server says so") await server.close("lost");
    else {
      await user.click(button("End turn"));
      await server.reply(refused("game_not_found"));
      await server.reply(refused("game_not_found"));
    }
    await expectPage("This game no longer exists", "The server lost this game because of a failure. We are sorry.");
    await user.click(button("Home"));
    expect(screen.getByRole("heading", { name: "Whox that?" })).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me", "/api/me"]);
  });

  it("because there is a new version, reloads the page", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { reload, hash: "" });
    const { user, server } = await openGame();
    act(() => server.socket.receive("game", { secret: "Mira" }));
    await expectPage("There is a new version of the game", "Your game is kept.");
    await user.click(button("Reload the page"));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
