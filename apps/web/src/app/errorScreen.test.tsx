import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18next from "i18next";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import App from "../App";
import { rememberLanguage } from "../i18n";
import { hasUnfinishedGame } from "../session";
import { MemoryStorage, startedSession } from "../session/testing";
import type { Language } from "@whox-that/core/shared";
import { ErrorBoundary } from "./ErrorBoundary";
import { APP_TITLE } from "./title";

/* No test may contact the API, and it gives App a failure to report. */
vi.mock("@whox-that/core/characters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@whox-that/core/characters")>()),
  createAvatarAdapter: () => ({ loadSet: () => Promise.reject(new Error("Katara 503")) }),
}));

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  localStorage.clear();
  // React also writes there what a boundary caught.
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const RAW = "Katara broke something";
function Broken(): never {
  throw new Error(RAW);
}

function renderBroken({ hasGame = false, onError = vi.fn() } = {}) {
  render(
    <ErrorBoundary onError={onError} hasUnfinishedGame={() => hasGame}>
      <Broken />
    </ErrorBoundary>,
  );
  return { onError, text: document.body.textContent };
}

describe("the error screen of the app", () => {
  it.each<[Language, string, string, string]>([
    ["en", "Something went wrong", "Reload the page", "Continue game"],
    ["es", "Algo salió mal", "Recargar la página", "Continuar partida"],
    ["pt", "Algo deu errado", "Recarregar a página", "Continuar jogo"],
  ])("speaks %s, takes the focus and reloads", async (language, title, reload, resume) => {
    rememberLanguage(language);
    const reloadPage = vi.fn();
    vi.stubGlobal("location", { reload: reloadPage });
    const { text } = renderBroken({ hasGame: true });
    expect(screen.getByRole("heading", { level: 1, name: title })).toHaveFocus();
    expect(screen.getByRole("main")).toHaveAttribute("lang", language);
    expect(text).toContain(resume);
    expect(text).not.toContain(RAW);
    await userEvent.click(screen.getByRole("button", { name: reload }));
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("says nothing of a kept game when there is none", () => {
    expect(renderBroken().text).not.toMatch(/unfinished|browser/);
  });

  it("reports only a safe code, and works if the reporter fails", () => {
    const onError = vi.fn(() => {
      throw new Error("The reporter is down");
    });
    renderBroken({ onError });
    expect(onError.mock.calls).toEqual([[{ code: "app_crashed" }]]);
    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  });

  it("uses English when even the language can't be known", () => {
    vi.spyOn(navigator, "languages", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    renderBroken();
    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  });

  it("stays out of the way while nothing fails", () => {
    const onError = vi.fn();
    render(
      <ErrorBoundary onError={onError} hasUnfinishedGame={() => true}>
        <p>All is well</p>
      </ErrorBoundary>,
    );
    expect(document.body).toHaveTextContent(/^All is well$/);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("the unfinished game of this browser", () => {
  it("exists only if it can be continued", async () => {
    const storage = new MemoryStorage();
    expect(hasUnfinishedGame(storage)).toBe(false);
    const session = await startedSession("player", { storage });
    expect(hasUnfinishedGame(storage)).toBe(true);
    for (const [key, value] of storage.items) storage.items.set(key, value.slice(1));
    expect(hasUnfinishedGame(storage)).toBe(false);
    session.act({ type: "setCard", position: 0, down: true });
    expect(hasUnfinishedGame(storage)).toBe(true);
  });

  it("doesn't exist when the browser refuses to tell", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(hasUnfinishedGame()).toBe(false);
  });
});

describe("the whole app", () => {
  it("shows the home screen and writes the code of a failure to the console", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: APP_TITLE })).toBeVisible();
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith("Game error: cards_not_loaded"));
    expect(JSON.stringify(log.mock.calls)).not.toContain("Katara");
  });

  it("shows the error screen even if the texts of the game can't start", async () => {
    rememberLanguage("es");
    vi.spyOn(i18next, "createInstance").mockImplementation(() => {
      throw new Error(RAW);
    });
    render(<StrictMode><App /></StrictMode>);
    expect(await screen.findByRole("heading", { level: 1, name: "Algo salió mal" })).toBeVisible();
    expect(document.body).not.toHaveTextContent("Continuar partida");
    expect(log).toHaveBeenCalledWith("Game error: app_crashed");
  });
});
