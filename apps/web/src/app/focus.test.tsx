import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { play } from "@whox-that/core/rival/testing";
import { button, card, HIDDEN, MINE, openGame, others, positionOf, refused, send, started } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const ASKED = play(started(), ["player", { type: "ask", text: "Is it female?" }]);
const ANSWERED = play(ASKED, ["rival", { type: "answer", text: "Yes, that fits." }]);
const LOWERING = play(ANSWERED, ["player", { type: "accept" }]);
const THEIR_TURN = play(started(), ["player", { type: "endTurn" }]);
const THEY_ASK = play(THEIR_TURN, ["rival", { type: "ask", text: "Is your character bald?" }]);

/** The person has ended their turn, and the server says so. */
async function afterMyTurn(options?: { small: boolean }) {
  const app = await openGame(started(), options);
  await app.user.click(button("End turn"));
  await app.server.reply();
  await app.server.show(THEIR_TURN);
  return app;
}

describe("where the focus goes", () => {
  it("follows the next control, from the field that closes to the button that appears", async () => {
    const { user, server } = await openGame();
    await send(user, "Your question", "Is it female?");
    await server.show(ASKED);
    await server.reply();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
    await server.show(ANSWERED);
    expect(button("Accept answer")).toHaveFocus();
    await user.click(button("Accept answer"));
    // The reply can also come before the game.
    await server.reply();
    await server.show(LOWERING);
    expect(button("End turn")).toHaveFocus();
  });

  it("stays where the player put it when the step changes", async () => {
    const { server } = await afterMyTurn();
    act(() => button("Leave").focus());
    await server.show(THEY_ASK);
    expect(button("Yes")).toBeVisible();
    expect(button("Leave")).toHaveFocus();
  });

  it("never leaves an open dialog when the step changes, and then goes back to what opened it", async () => {
    const { user, server } = await afterMyTurn();
    await user.click(button("Leave"));
    // A click on the text takes the focus out of the buttons.
    await user.click(within(screen.getByRole("dialog")).getByRole("heading"));
    await server.show(THEY_ASK);
    expect(button("Yes")).toBeInTheDocument();
    expect(document.body).toHaveFocus();
    await user.click(button("Keep playing"));
    expect(button("Leave")).toHaveFocus();
  });

  it("goes to the next control when nothing had it before the dialog", async () => {
    const { user } = await openGame();
    // Safari doesn't focus a button that is clicked.
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.click(button("Leave"));
    await user.click(button("Keep playing"));
    expect(screen.getByRole("textbox", { name: "Your question" })).toHaveFocus();
  });

  it("goes to the next control when what opened the dialog is gone", async () => {
    const { user, server } = await openGame();
    const { id, name } = others[0]!;
    await user.click(button("Make a guess"));
    await user.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
    await user.click(button(`Guess ${name}`));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Make a guess")).toHaveFocus();
    await server.show(play(started(), ["player", { type: "guess", character: id }]));
    await server.reply();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
  });

  it.each([false, true])("isn't lost with the button of the last card, if a card goes back (small screen: %s)", async (small) => {
    const [last, other, ...rest] = others;
    const twoUp = play(
      LOWERING,
      ...[MINE, HIDDEN, ...rest].map(
        ({ id }) => ["player", { type: "setCard", position: positionOf(LOWERING, id), down: true }] as const,
      ),
    );
    const { user, server } = await openGame(twoUp, { small });
    await user.click(await card(other!.name));
    act(() => button(`Guess ${last!.name}`).focus());
    await server.reply(refused("server_error"));
    expect(screen.queryByRole("button", { name: `Guess ${last!.name}` })).toBeNull();
    expect(button("End turn")).toHaveFocus();
  });

  it("leaves Close when the answer arrives in the chat of a small screen", async () => {
    const { user, server } = await openGame(started(), { small: true });
    await user.click(button("Ask a question"));
    await send(user, "Your question", "Is it female?");
    await server.reply();
    await server.show(ASKED);
    expect(button("Close")).toHaveFocus();
    await server.show(ANSWERED);
    expect(button("Accept answer")).toHaveFocus();
  });

  it("goes from the chat button to a new next step on the board of a small screen", async () => {
    const { user, server } = await afterMyTurn({ small: true });
    expect(button("Open the chat")).toHaveFocus();
    await server.show(THEIR_TURN, { rivalTyping: false });
    expect(button("Try again")).toHaveFocus();
    await user.click(button("Try again"));
    await server.show(THEIR_TURN);
    await server.reply();
    expect(button("Open the chat")).toHaveFocus();
  });
});
