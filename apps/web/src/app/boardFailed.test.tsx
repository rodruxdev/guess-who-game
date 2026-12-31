import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, openApp, openGame, started } from "./testing";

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
  const alert = (await screen.findByText(/The board didn't load/)).parentElement!;
  expect(alert).toHaveRole("alert");
  const reload = within(alert).getByRole("button", { name: "Reload the page" });
  expect(reload.closest("[inert]")).toBeNull();
  expect(button("Play against the simple rival")).toBeEnabled();
});

it("keeps that button out of reach while the chat covers it", async () => {
  const { user } = await openGame(started(), { small: true });
  const alert = await screen.findByText(/The board didn't load/);
  expect(alert.closest("[inert]")).toBeNull();
  await user.click(button(/Ask a question/));
  expect(alert.closest("[inert]")).not.toBeNull();
});
