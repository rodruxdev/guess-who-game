import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, openGame, plainRival, send } from "./testing";

afterEach(() => vi.unstubAllGlobals());

/** A rival's reply that arrives when the test says so. */
function later() {
  let reply: (value: unknown) => void = () => {};
  const promise = new Promise((resolve) => (reply = resolve));
  return { wait: () => promise, arrive: (value: unknown) => act(async () => reply(await value)) };
}
const YES = { type: "answer", text: "Yes, that fits." };
const QUESTION = { type: "ask", text: "Is your character bald?" };

describe("where the focus goes", () => {
  it("follows the next control, from the field that closes to the button that appears", async () => {
    const answer = later();
    const { user } = await openGame({ rival: plainRival({ answer: answer.wait }) });
    await send(user, "Your question", "Is it female?");
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
    await answer.arrive(YES);
    expect(button("Accept answer")).toHaveFocus();
    await user.click(button("Accept answer"));
    expect(button("End turn")).toHaveFocus();
  });

  it("stays where the player put it when the step changes", async () => {
    const turn = later();
    const { user } = await openGame({ rival: plainRival({ playTurn: turn.wait }) });
    await user.click(button("End turn"));
    act(() => button("Leave").focus());
    await turn.arrive(QUESTION);
    expect(button("Yes")).toBeVisible();
    expect(button("Leave")).toHaveFocus();
  });

  it("never leaves an open dialog when the step changes, and then goes back to what opened it", async () => {
    const turn = later();
    const { user } = await openGame({ rival: plainRival({ playTurn: turn.wait }) });
    await user.click(button("End turn"));
    await user.click(button("Leave"));
    // A click on the text takes the focus out of the buttons.
    await user.click(within(screen.getByRole("dialog")).getByRole("heading"));
    await turn.arrive(QUESTION);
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
    const { user } = await openGame({ rival: plainRival({ playTurn: later().wait }) });
    await user.click(button("Make a guess"));
    await user.click(screen.getByRole("radio", { name: /^ExtraC/ }));
    await user.click(button("Guess ExtraC"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
  });

  it("leaves Close when the answer arrives in the chat of a small screen", async () => {
    const answer = later();
    const { user } = await openGame({ small: true, rival: plainRival({ answer: answer.wait }) });
    await user.click(button("Ask a question"));
    await send(user, "Your question", "Is it female?");
    expect(button("Close")).toHaveFocus();
    await answer.arrive(YES);
    expect(button("Accept answer")).toHaveFocus();
  });

  it("goes from the chat button to a new next step on the board of a small screen", async () => {
    const playTurn = vi.fn(later().wait).mockRejectedValueOnce(new Error("503"));
    const { user } = await openGame({ small: true, rival: plainRival({ playTurn }) });
    await user.click(button("End turn"));
    await waitFor(() => expect(button("Try again")).toHaveFocus());
    await user.click(button("Try again"));
    expect(button("Open the chat")).toHaveFocus();
  });
});
