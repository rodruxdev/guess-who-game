import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, card, openGame, send } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const chat = () => screen.queryByRole("log");
const openChat = async (user: Awaited<ReturnType<typeof openGame>>["user"]) => {
  await user.click(button("Ask a question"));
  expect(chat()).toBeVisible();
};

describe("on a small screen", () => {
  it("starts on the board, with the step and one button for the next one", async () => {
    await openGame({ small: true });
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
    const { user } = await openGame({ small: true });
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
    const { user } = await openGame({ small: true });
    await openChat(user);
    await send(user, "Your question", "Is it female?");
    await user.click(await screen.findByRole("button", { name: "Accept answer" }));
    expect(chat()).toBeNull();
    expect(button("End turn")).toHaveFocus();
    await user.click(await card("ExtraC"));
    await user.click(button("End turn"));
    const next = await screen.findByRole("button", { name: /Answer the rival/ });
    expect(next).toHaveAccessibleName("Answer the rival, 1 new message");
    expect(chat()).toBeNull();
    await user.click(next);
    expect(within(screen.getByRole("log")).getByText("Is your character bald?")).toBeVisible();
  });

  it("can end the turn or guess from the board, without opening the chat", async () => {
    const { user } = await openGame({ small: true });
    expect(button("End turn")).toBeVisible();
    await user.click(button("Make a guess"));
    await user.click(button("Cancel"));
    await user.click(button("End turn"));
    expect(await screen.findByRole("button", { name: /Answer the rival/ })).toBeVisible();
  });

  it("only closes the dialog with Escape when one is open over the chat", async () => {
    const { user } = await openGame({ small: true });
    await openChat(user);
    await user.click(within(screen.getByRole("region", { name: "Chat" })).getByRole("button", { name: "Make a guess" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(chat()).toBeVisible();
  });

  it("keeps the chat inside the part of the screen the keyboard leaves free", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    const { user } = await openGame({ small: true });
    await openChat(user);
    const panel = screen.getByRole("region", { name: "Chat" });
    Object.assign(viewport, { height: 420, offsetTop: 12 });
    act(() => void viewport.dispatchEvent(new Event("resize")));
    expect(panel).toHaveStyle({ height: "420px", top: "12px" });
  });
});
