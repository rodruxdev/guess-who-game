import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, openApp } from "./testing";

vi.mock("./board/GameBoard", () => ({
  default: () => {
    throw new Error("The board can't start");
  },
}));

// React also writes there what the boundary caught.
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("says that the board didn't load, with a button that works on the home page", async () => {
  await openApp();
  const alert = await screen.findByRole("alert");
  const reload = within(alert).getByRole("button", { name: "Reload the page" });
  expect(reload.closest("[inert]")).toBeNull();
  expect(button(/Play against the AI/)).toBeEnabled();
});

it("keeps that button out of reach while the chat covers it", async () => {
  const { user } = await openGameWithoutBoard();
  const alert = await screen.findByRole("alert");
  expect(alert.closest("[inert]")).toBeNull();
  await user.click(button(/Ask a question/));
  expect(alert.closest("[inert]")).not.toBeNull();
});

/** Without the board, the character is chosen with the button that picks one. */
async function openGameWithoutBoard() {
  const app = await openApp({ small: true });
  await app.user.click(button(/Play against the AI/));
  await app.user.click(await screen.findByRole("button", { name: "Choose for me" }));
  await app.user.click(button("Play with this character"));
  return app;
}
