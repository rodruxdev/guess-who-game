import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberLanguage } from "../i18n";
import type { Language } from "@whox-that/core/shared";
import { OneTab } from "./OneTab";
import { hiddenIn, openGame } from "./testing";

/** The part of the browser's locks that the app uses: one owner, a queue, and stealing. */
class FakeLocks {
  private owner: { lose: () => void } | null = null;
  private queue: (() => void)[] = [];

  request(_name: string, options: LockOptions, callback: () => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const lose = () => reject(new DOMException("Stolen", "AbortError"));
      const take = () => {
        const mine = { lose };
        this.owner = mine;
        void callback().then(() => {
          resolve();
          if (this.owner !== mine) return;
          this.owner = null;
          this.queue.shift()?.();
        });
      };
      if (options.steal) {
        this.owner?.lose();
        take();
      } else if (this.owner) {
        this.queue.push(take);
        options.signal?.addEventListener("abort", () => {
          this.queue = this.queue.filter((waiting) => waiting !== take);
          lose();
        });
      } else take();
    });
  }
}

const useLocks = (locks: unknown) => vi.stubGlobal("navigator", { language: "en", languages: ["en"], locks });

/** Each one is a page of the same browser. */
function openTab() {
  const { container, unmount } = render(
    <StrictMode>
      <OneTab>
        <p>The game</p>
      </OneTab>
    </StrictMode>,
  );
  const tab = within(container);
  return {
    close: unmount,
    plays: () => waitFor(() => expect(tab.getByText("The game")).toBeInTheDocument()),
    isBlocked: async () => {
      const heading = await tab.findByRole("heading", { name: "The game is open in another tab" });
      // The page moves the focus just after it draws the message.
      await waitFor(() => expect(heading).toHaveFocus());
      expect(tab.queryByText("The game")).toBeNull();
    },
    playHere: () => userEvent.click(tab.getByRole("button", { name: "Play here" })),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("only one tab plays", () => {
  it("blocks the second tab and leaves the first one alone", async () => {
    useLocks(new FakeLocks());
    const first = openTab();
    await first.plays();
    const second = openTab();
    await second.isBlocked();
    await first.plays();
  });

  it("moves the game to the tab that asks for it, back and forth", async () => {
    useLocks(new FakeLocks());
    const [first, second] = [openTab(), openTab()];
    await first.plays();
    await second.isBlocked();
    await second.playHere();
    await second.plays();
    await first.isBlocked();
    await first.playHere();
    await first.plays();
    await second.isBlocked();
  });

  it("goes on by itself when the other tab is closed", async () => {
    useLocks(new FakeLocks());
    const [first, second] = [openTab(), openTab()];
    await second.isBlocked();
    first.close();
    await second.plays();
  });

  it("shows no message while a page that is being reloaded lets go", async () => {
    vi.useFakeTimers();
    useLocks(new FakeLocks());
    const before = openTab();
    openTab();
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.queryByRole("heading")).toBeNull();
    before.close();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("The game")).toBeInTheDocument();
  });

  it.each([
    ["has no locks, as on a page without https", undefined],
    ["refuses them", { request: () => Promise.reject(new DOMException("No", "SecurityError")) }],
  ])("lets every tab play if the browser %s", async (_why, locks) => {
    useLocks(locks);
    await openTab().plays();
    await waitFor(() => expect(screen.queryByRole("heading")).toBeNull());
  });

  it.each<[Language, string, string]>([
    ["es", "El juego está abierto en otra pestaña", "Jugar aquí"],
    ["pt", "O jogo está aberto em outra aba", "Jogar aqui"],
  ])("speaks %s", async (language, title, playHere) => {
    rememberLanguage(language);
    useLocks(new FakeLocks());
    openTab();
    openTab();
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("lang", language);
    expect(screen.getByRole("button", { name: playHere })).toBeInTheDocument();
  });
});

describe("a tab that stops playing", () => {
  it("stops the rival and keeps the unfinished game", async () => {
    let signal: AbortSignal | undefined;
    const { session, storage, unmount } = await openGame({
      first: "rival",
      rival: {
        answer: () => new Promise(() => {}),
        findMismatches: () => Promise.resolve([]),
        playTurn: (context) => {
          signal = context.signal;
          return new Promise(() => {});
        },
      },
    });
    await waitFor(() => expect(signal?.aborted).toBe(false));
    const hidden = hiddenIn(storage);
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(session.getSnapshot()).toMatchObject({ status: "idle", canResume: true });
    expect(hiddenIn(storage)).toEqual(hidden);
  });
});
