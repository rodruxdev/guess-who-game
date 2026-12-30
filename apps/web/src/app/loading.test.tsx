import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { button, openApp } from "./testing";

afterEach(() => vi.unstubAllGlobals());

/* Alone in its file: the board is only downloaded once. */
it("shows a drawing with a short text until the board is there, and never blocks the menu", async () => {
  await openApp();
  expect(screen.getByText("Setting up the board…")).toBeVisible();
  expect(button("Play against the simple rival")).toBeEnabled();
  await waitFor(() => expect(screen.queryByText("Setting up the board…")).toBeNull());
  expect(document.querySelector(".gw-fallback")).not.toBeNull();
});
