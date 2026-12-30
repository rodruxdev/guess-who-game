import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { play } from "@whox-that/core/rival/testing";
import { button, card, openGame, others, refused, said, started } from "./testing";
import { NOTICE_ID } from "./ui/SendButton";

afterEach(() => vi.unstubAllGlobals());

const QUESTION = "Is your character bald?";
const ANSWERED = play(
  started(),
  ["player", { type: "ask", text: "Is it female?" }],
  ["rival", { type: "answer", text: "Yes, that fits." }],
);
const LOWERING = play(ANSWERED, ["player", { type: "accept" }]);
const THEY_ASK = play(LOWERING, ["player", { type: "endTurn" }], ["rival", { type: "ask", text: QUESTION }]);

const chat = () => screen.queryByRole("log");
const openChat = async (user: Awaited<ReturnType<typeof openGame>>["user"]) => {
  await user.click(button("Ask a question"));
  expect(chat()).toBeVisible();
};

describe("on a small screen", () => {
  it("starts on the board, with the step and one button for the next one", async () => {
    await openGame(started(), { small: true });
    expect(chat()).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
    expect(button("Ask a question")).toBeVisible();
    expect(await card("ExtraC")).toBeInTheDocument();
  });

  it.each<[string, (user: Awaited<ReturnType<typeof openGame>>["user"]) => Promise<void>]>([
    ["Close", (user) => user.click(button("Close"))],
    ["Escape", (user) => user.keyboard("{Escape}")],
    ["Back", () => act(() => Promise.resolve(history.back()))],
  ])("closes the chat with %s, keeps the draft and gives the focus back", async (_, close) => {
    const { user } = await openGame(started(), { small: true });
    await openChat(user);
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(field).toHaveFocus();
    await user.type(field, "Is it");
    screen.getByRole("log").scrollTop = 40;
    await close(user);
    await waitFor(() => expect(chat()).toBeNull());
    expect(button("Ask a question")).toHaveFocus();
    await openChat(user);
    expect(screen.getByRole("textbox", { name: "Your question" })).toHaveValue("Is it");
    expect(screen.getByRole("log").scrollTop).toBe(40);
  });

  it("counts new messages, and accepting the answer goes back to the board to end the turn", async () => {
    const { user, server } = await openGame(ANSWERED, { small: true });
    await user.click(button("Read the answer"));
    await user.click(button("Accept answer"));
    expect(chat()).toBeVisible();
    await server.reply();
    await server.show(LOWERING);
    expect(chat()).toBeNull();
    expect(button("End turn")).toHaveFocus();
    await server.show(THEY_ASK, { messages: [said("rival", QUESTION)] });
    const next = button(/Answer the rival/);
    expect(next).toHaveAccessibleName("Answer the rival, 1 new message");
    expect(chat()).toBeNull();
    await user.click(next);
    expect(within(screen.getByRole("log")).getByText(QUESTION)).toBeVisible();
  });

  it("can end the turn or guess from the board, and only the guess opens the chat", async () => {
    const { user, server } = await openGame(started(), { small: true });
    await user.click(button("End turn"));
    await server.reply();
    expect(chat()).toBeNull();
    const { name } = others[0]!;
    await user.click(button("Make a guess"));
    await user.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
    await user.click(button(`Guess ${name}`));
    await server.reply();
    expect(chat()).toBeVisible();
    expect(server.actions()).toEqual([{ type: "endTurn" }, { type: "guess", character: others[0]!.id }]);
  });

  it("says over the board why an action was refused, because the chat is closed", async () => {
    const { user, server } = await openGame(started(), { small: true });
    await user.click(button("End turn"));
    await server.reply(refused("server_error"));
    const text = "The server has a problem. Try again in a moment.";
    expect(document.getElementById(NOTICE_ID)).toHaveTextContent(text);
    expect(within(screen.getByRole("region", { name: "Board" })).getByText(text)).toBeInTheDocument();
    await openChat(user);
    expect(document.getElementById(NOTICE_ID)).toBeEmptyDOMElement();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });

  it("only closes the dialog with Escape when one is open over the chat", async () => {
    const { user } = await openGame(started(), { small: true });
    await openChat(user);
    await user.click(within(screen.getByRole("region", { name: "Chat" })).getByRole("button", { name: "Make a guess" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(chat()).toBeVisible();
  });

  it("keeps the chat inside the part of the screen the keyboard leaves free", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    const { user } = await openGame(started(), { small: true });
    await openChat(user);
    const panel = screen.getByRole("region", { name: "Chat" });
    Object.assign(viewport, { height: 420, offsetTop: 12 });
    act(() => void viewport.dispatchEvent(new Event("resize")));
    expect(panel).toHaveStyle({ height: "420px", top: "12px" });
  });
});
