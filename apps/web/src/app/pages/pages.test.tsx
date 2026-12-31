import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESUME_HOURS } from "@whox-that/core/game";
import { type Language, LANGUAGES } from "@whox-that/core/shared";
import { rememberLanguage } from "../../i18n/light";
import { DAILY_AI_GAMES, OPENAI_DAYS, REPORT_DAYS } from "../numbers";
import { APP_TITLE } from "../title";
import { PAGES, TextPage } from ".";
import { TEXTS } from "./texts";

const { loaded, load, draft } = vi.hoisted(() => {
  const loaded: string[] = [];
  const load = (name: string) => {
    loaded.push(name);
    return {};
  };
  return { loaded, load, draft: { isDraft: true } };
});
/* What the game needs and a text doesn't. They say it when something loads them. */
vi.mock("three", () => load("three"));
vi.mock("@react-three/fiber", () => load("@react-three/fiber"));
vi.mock("socket.io-client", () => load("socket.io-client"));
vi.mock("i18next", () => load("i18next"));
vi.mock("../../session", () => load("session"));
vi.mock("./draft", async (original) => ({
  ...(await original<typeof import("./draft")>()),
  get IS_DRAFT() {
    return draft.isDraft;
  },
}));

/** What the files of the web app say, by their path. */
const FILES = import.meta.glob<string>(["../../../{privacy,parents}/index.html", "../../../vite.config.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const fileOf = (path: string) => FILES[`../../../${path}`] ?? "";
const EACH = PAGES.flatMap((page) => LANGUAGES.map((language) => [page, language] as const));
const main = () => screen.getByRole("main");
const robots = () => document.querySelector('meta[name="robots"]');

function open(page: (typeof PAGES)[number], language: Language = "en") {
  rememberLanguage(language);
  return render(<TextPage page={page} />);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  draft.isDraft = true;
  vi.unstubAllEnvs();
});

/** The same tree, with only the numbers of each text. */
function shapeOf(texts: unknown): unknown {
  if (typeof texts === "string") return texts.trim() === "" ? "empty" : (texts.match(/\d+/g) ?? []).sort().join();
  if (Array.isArray(texts)) return texts.map(shapeOf);
  return Object.fromEntries(Object.entries(texts as object).map(([key, value]) => [key, shapeOf(value)]));
}

describe("the texts", () => {
  it.each(["es", "pt"] as const)("%s has the same parts and the same numbers as English", (language) => {
    expect(JSON.stringify(shapeOf(TEXTS.en))).not.toContain("empty");
    expect(shapeOf(TEXTS[language])).toEqual(shapeOf(TEXTS.en));
  });

  it("have the numbers of the rules and of the server", () => {
    const { unmount } = open("privacy");
    expect(main()).toHaveTextContent(`ends by itself after ${RESUME_HOURS} hours`);
    expect(main()).toHaveTextContent(`It can keep this for up to ${OPENAI_DAYS} days`);
    expect(main()).toHaveTextContent(`${REPORT_DAYS} days. It is encrypted`);
    unmount();
    open("parents");
    expect(main()).toHaveTextContent(`With an account, there are ${DAILY_AI_GAMES} each day.`);
  });
});

describe.each(EACH)("%s in %s", (page, language) => {
  it("has its title, its headings in order, the draft line and the date", () => {
    open(page, language);
    const { title } = TEXTS[language][page];
    expect(document.documentElement.lang).toBe(language);
    expect(document.title).toBe(`${title} · ${APP_TITLE}`);
    const [first, ...others] = screen.getAllByRole("heading");
    expect(first).toHaveTextContent(title);
    expect(first!.tagName).toBe("H1");
    expect(others.length).toBeGreaterThan(4);
    expect(new Set(others.map(({ tagName }) => tagName))).toEqual(new Set(["H2"]));
    expect(
      screen.getByText(
        {
          en: "This text is a draft. A lawyer hasn't checked it yet.",
          es: "Este texto es un borrador. Todavía no lo revisó ningún abogado.",
          pt: "Este texto é um rascunho. Ele ainda não foi revisado por um advogado.",
        }[language],
      ),
    ).toBeVisible();
    expect(main().querySelector("time")).toHaveTextContent(
      { en: /^\w+ \d+, 20\d\d$/, es: /^\d+ de \w+ de 20\d\d$/, pt: /^\d+ de \w+ de 20\d\d$/ }[language],
    );
  });

  it("goes to the game and to the other page", () => {
    open(page, language);
    const [other] = PAGES.filter((each) => each !== page);
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toContain(import.meta.env.BASE_URL);
    expect(links).toContain(`${import.meta.env.BASE_URL}${other}/`);
    expect(screen.getByRole("link", { name: TEXTS[language][other!].title })).toBeVisible();
  });
});

describe("a page", () => {
  it("has tables that a screen reader can read, also when a phone shows them as blocks", () => {
    open("privacy");
    const tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(5);
    for (const table of tables) {
      expect(table).toHaveAccessibleName();
      expect(within(table).getAllByRole("columnheader")).toHaveLength(3);
      const [, ...rows] = within(table).getAllByRole("row");
      for (const row of rows) {
        expect(within(row).getAllByRole("rowheader")).toHaveLength(1);
        expect(within(row).getAllByRole("cell")).toHaveLength(2);
        // The browser forgets what a table is when the style changes it, so its roles are written.
        for (const part of [row, ...row.children]) expect(part).toHaveAttribute("role");
      }
    }
  });

  it("changes the language, and the game will have it too", async () => {
    open("parents");
    await userEvent.click(screen.getByRole("button", { name: "pt, Português" }));
    expect(screen.getByRole("heading", { level: 1, name: "Para os pais" })).toBeVisible();
    expect(screen.getByRole("button", { name: "pt, Português" })).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.lang).toBe("pt");
    expect({ ...localStorage }).toEqual({ "whox-that.language": "pt" });
  });

  it.each(PAGES)("isn't for search engines while it is a draft: %s", (page) => {
    const first = open(page);
    expect(robots()).toHaveAttribute("content", "noindex");
    first.unmount();
    draft.isDraft = false;
    open(page);
    expect(robots()).toBeNull();
    expect(screen.queryByText(/draft/)).toBeNull();
  });

  it.each(PAGES)("says how to write to us, or that nobody can yet: %s", (page) => {
    for (const nothing of ["", "  "]) {
      vi.stubEnv("VITE_CONTACT_EMAIL", nothing);
      const { unmount } = open(page);
      expect(main()).toHaveTextContent("There is no contact address yet.");
      unmount();
    }
    vi.stubEnv("VITE_CONTACT_EMAIL", " hello@game.example ");
    open(page);
    expect(screen.getByRole("link", { name: "hello@game.example" })).toHaveAttribute("href", "mailto:hello@game.example");
    expect(main()).not.toHaveTextContent("There is no contact address yet.");
  });
});

describe("the address of each page", () => {
  it.each(PAGES)("has a file that opens it, without the game and without other sites: %s", async (page) => {
    const html = new DOMParser().parseFromString(fileOf(`${page}/index.html`), "text/html");
    expect(html.querySelector("script")?.getAttribute("src")).toBe("/src/pages.tsx");
    expect(html.documentElement.outerHTML).not.toMatch(/(src|href)="(https?:)?\/\//);
    document.body.innerHTML = html.body.innerHTML;
    vi.resetModules();
    await import("../../pages");
    await waitFor(() => expect(main()).toHaveTextContent(TEXTS.en[page].lead));
    expect(loaded).toEqual([]);
    document.body.innerHTML = "";
  });

  it.each(PAGES)("is in the build: %s", (page) => {
    expect(fileOf("vite.config.ts")).toContain(`"${page}/index.html"`);
  });
});
