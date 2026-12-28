import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANGUAGE_KEY } from "../i18n";
import { CAST } from "@whox-that/core/rival/testing";
import { adapterFor, MemoryStorage } from "../session/testing";
import { APP_TITLE } from "./title";
import { button, card, MINE, openApp, openGame } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("home", () => {
  it("says what the game is, who the rival is and whose the characters are", async () => {
    await openApp();
    expect(screen.getByRole("heading", { level: 1, name: APP_TITLE })).toBeVisible();
    expect(document.title).toBe(APP_TITLE);
    expect(screen.getByText(/ask good questions and find your rival's/)).toBeVisible();
    expect(button(/Play against the AI/)).toHaveAccessibleDescription(/not a real AI/);
    expect(button(/Play against the AI/)).toHaveClass("bg-orange");
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Unofficial fan project. Character names and pictures belong to their owners and come from a third-party API.",
    );
    expect(screen.queryByRole("button", { name: /Continue game/ })).toBeNull();
  });

  it.each(["Play with a friend", "Sign in", "Join"])("is honest that %s is not ready", async (name) => {
    const { user, session } = await openApp();
    await user.click(button(name));
    const dialog = screen.getByRole("dialog", { name: "Coming soon" });
    expect(dialog).toHaveTextContent(/not ready yet/);
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button(name)).toHaveFocus();
    expect(session.getSnapshot().status).toBe("idle");
  });

  it("changes the language, the page's lang and the rival's language, and remembers it", async () => {
    const { user, session } = await openApp();
    expect(document.documentElement.lang).toBe("en");
    // The name has the text that is shown, for people who control the page with their voice.
    expect(button("es, Español")).toHaveTextContent("es");
    await user.click(button("es, Español"));
    expect(button(/Jugar contra la IA/)).toBeVisible();
    expect(button("es, Español")).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.lang).toBe("es");
    expect(session.getSnapshot().language).toBe("es");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("es");
    await user.click(button("pt, Português"));
    expect(button(/Jogar contra a IA/)).toBeVisible();
  });
});

describe("an unfinished game", () => {
  it("is continued where it was", async () => {
    const storage = new MemoryStorage();
    const { user, unmount } = await openGame({ storage });
    await user.click(await card("ExtraC"));
    unmount();
    const again = await openApp({ storage });
    expect(button("Continue game")).toHaveClass("bg-orange");
    expect(button(/Play against the AI/)).not.toHaveClass("bg-orange");
    await again.user.click(button("Continue game"));
    expect(await card("ExtraC")).toHaveAccessibleName("ExtraC, down");
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
  });

  it("is only replaced after asking", async () => {
    const storage = new MemoryStorage();
    const { user, unmount } = await openGame({ storage });
    await user.click(await card("ExtraC"));
    unmount();
    const again = await openApp({ storage });
    const before = [...storage.items.values()];
    await again.user.click(button(/Play against the AI/));
    const dialog = screen.getByRole("dialog", { name: "Start a new game?" });
    await again.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect([...storage.items.values()]).toEqual(before);
    await again.user.click(button(/Play against the AI/));
    await again.user.click(button("Delete it and start"));
    expect(await screen.findByRole("heading", { name: "Choose your character" })).toBeVisible();
    expect(await card("ExtraC")).toHaveAccessibleName("ExtraC, up");
  });
});

describe("the board before a game", () => {
  it("already shows the characters of the next one", async () => {
    const { session, user } = await openApp();
    await waitFor(() => expect(session.getSnapshot().characters).toHaveLength(24));
    const names = session.getSnapshot().characters.map(({ name }) => name);
    await user.click(button(/Play against the AI/));
    expect(await card(names[0]!)).toBeInTheDocument();
    expect(session.getSnapshot().characters.map(({ name }) => name)).toEqual(names);
  });
});

describe("choosing", () => {
  it("shows 24 cards and says why it can't go on until one is picked", async () => {
    const { user, session } = await openApp();
    await user.click(button(/Play against the AI/));
    const heading = await screen.findByRole("heading", { name: "Choose your character" });
    expect(heading).toHaveFocus();
    const board = await screen.findByRole("group", { name: "Your cards" });
    expect(within(board).getAllByRole("button")).toHaveLength(24);
    const confirm = button("Play with this character");
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription("Select a card on the board to continue.");

    await user.click(await card(MINE.name));
    expect(await card(MINE.name)).toHaveAttribute("aria-current", "true");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(session.getSnapshot().view?.own.secret).toBe(MINE.id);
  });

  it("can choose at random", async () => {
    const { user, session } = await openApp();
    await user.click(button(/Play against the AI/));
    await user.click(await screen.findByRole("button", { name: "Choose for me" }));
    await user.click(button("Play with this character"));
    expect(CAST.map(({ id }) => id)).toContain(session.getSnapshot().view?.own.secret);
  });

  it("offers a retry when the cards don't load", async () => {
    // Once when the page opens and once when the game starts.
    const loadSet = vi
      .fn(() => adapterFor().loadSet())
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));
    const { user } = await openApp({ adapter: adapterFor(CAST, { loadSet }) });
    await user.click(button(/Play against the AI/));
    expect(await screen.findByRole("alert")).toHaveTextContent("The cards didn't load");
    await user.click(button("Try again"));
    await waitFor(async () => expect(await card(MINE.name)).toBeInTheDocument());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
