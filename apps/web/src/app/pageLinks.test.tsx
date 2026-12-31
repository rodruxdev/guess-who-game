import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TRANSLATIONS } from "../i18n";
import { guest } from "../session/testing";
import { TEXTS } from "./pages/texts";
import { button, openApp } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const addressOf = (page: string) => `${import.meta.env.BASE_URL}${page}/`;
/** The links to our pages, with their address and if they open another tab. */
const linksIn = (place: HTMLElement) =>
  within(place)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")!.startsWith("/"))
    .map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("target")]);
const dialog = (name: string) => screen.getByRole("dialog", { name });

it.each([
  ["en", "Privacy", "For parents"],
  ["es", "Privacidad", "Para padres"],
  ["pt", "Privacidade", "Para os pais"],
] as const)("the home screen has a link to each page, in the same tab: %s", async (language, privacy, parents) => {
  await openApp({ language });
  expect(linksIn(screen.getByRole("contentinfo"))).toEqual([
    [privacy, addressOf("privacy"), null],
    [parents, addressOf("parents"), null],
  ]);
  expect([privacy, parents]).toEqual([TEXTS[language].privacy.title, TEXTS[language].parents.title]);
});

it("a dialog opens them in another tab, so nothing of it is lost", async () => {
  const { user } = await openApp({ me: { ...guest(), signIn: ["email"] } });
  const privacy = ["Privacy", addressOf("privacy"), "_blank"];
  const parents = ["For parents", addressOf("parents"), "_blank"];

  await user.click(button("What happens with what you write"));
  expect(linksIn(dialog("What happens with what you write"))).toEqual([privacy]);
  await user.click(button("Close"));
  await user.click(button("Play against the AI"));
  expect(linksIn(dialog("Before you play against the AI"))).toEqual([parents]);
  await user.click(button("Cancel"));
  await user.click(button("Sign in"));
  expect(linksIn(dialog("Sign in"))).toEqual([privacy, parents]);
  // The focus is still where the person starts.
  expect(screen.getByRole("textbox", { name: "Your email" })).toHaveFocus();
});

it.each(["en", "es", "pt"] as const)("the pages name the buttons as the game does: %s", (language) => {
  const { account, home } = TRANSLATIONS[language];
  const [privacy, parents] = [TEXTS[language].privacy, TEXTS[language].parents].map((page) => JSON.stringify(page));
  for (const page of [privacy, parents]) {
    expect(page).toContain(account.yours);
    expect(page).toContain(account.delete);
  }
  expect(parents).toContain(home.playSimple);
});
