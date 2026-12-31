import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18next from "i18next";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import App from "../App";
import { rememberLanguage } from "../i18n";
import type { Language } from "@whox-that/core/shared";
import { ErrorBoundary } from "./ErrorBoundary";
import { APP_TITLE } from "./title";

/* No test may contact the API or the server, and it gives App a failure to report. */
vi.mock("@whox-that/core/characters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@whox-that/core/characters")>()),
  createAvatarAdapter: () => ({ loadSet: () => Promise.reject(new Error("Katara 503")) }),
}));

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("Katara 503")));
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

function renderBroken(onError = vi.fn()) {
  render(
    <ErrorBoundary onError={onError}>
      <Broken />
    </ErrorBoundary>,
  );
  return { onError, text: document.body.textContent };
}

describe("the error screen of the app", () => {
  it.each<[Language, string, string, string]>([
    ["en", "Something went wrong", "Reload the page", "An unfinished game is kept."],
    ["es", "Algo salió mal", "Recargar la página", "Una partida sin terminar se conserva."],
    ["pt", "Algo deu errado", "Recarregar a página", "Um jogo inacabado é mantido."],
  ])("speaks %s, takes the focus and reloads", async (language, title, reload, kept) => {
    rememberLanguage(language);
    const reloadPage = vi.fn();
    vi.stubGlobal("location", { reload: reloadPage });
    const { text } = renderBroken();
    expect(screen.getByRole("heading", { level: 1, name: title })).toHaveFocus();
    expect(screen.getByRole("main")).toHaveAttribute("lang", language);
    expect(text).toContain(kept);
    expect(text).not.toContain(RAW);
    await userEvent.click(screen.getByRole("button", { name: reload }));
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("reports only a safe code, and works if the reporter fails", () => {
    const onError = vi.fn(() => {
      throw new Error("The reporter is down");
    });
    renderBroken(onError);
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
      <ErrorBoundary onError={onError}>
        <p>All is well</p>
      </ErrorBoundary>,
    );
    expect(document.body).toHaveTextContent(/^All is well$/);
    expect(onError).not.toHaveBeenCalled();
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
    expect(log).toHaveBeenCalledWith("Game error: app_crashed");
  });
});
