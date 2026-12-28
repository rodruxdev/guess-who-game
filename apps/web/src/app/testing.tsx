import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { createI18n } from "../i18n";
import type { Rival, RivalContext } from "@whox-that/core/rival";
import { CAST, createSeededRandom } from "@whox-that/core/rival/testing";
import type { GameSessionOptions } from "../session";
import { instantRival, MemoryStorage, newSession } from "../session/testing";
import type { Language } from "@whox-that/core/shared";
import { GameApp } from "./GameApp";

export const MINE = CAST[0]!;

/** Answers "Yes", always asks the same and lowers its first card up each turn. */
export const plainRival = (changes: Partial<Rival> = {}): Rival => ({
  answer: () => Promise.resolve({ type: "answer", text: "Yes, that fits." }),
  playTurn: ({ view }: RivalContext) =>
    Promise.resolve(
      view.phase === "asking"
        ? { type: "ask", text: "Is your character bald?" }
        : {
            type: "cards",
            lower: view.own.cards.filter(({ down }) => !down).slice(0, 1).map(({ character }) => character),
            raise: [],
            guess: null,
          },
    ),
  findMismatches: (context) => instantRival().findMismatches(context),
  ...changes,
});

/**
 * The same seed gives the same cards, turn order and hidden character. Both sides
 * may have the same one, but then no test could tell them apart.
 */
async function seedFor(first: "player" | "rival"): Promise<number> {
  for (let seed = 1; seed < 50; seed++) {
    const storage = new MemoryStorage();
    const session = newSession({ random: createSeededRandom(seed), storage });
    await session.start();
    const { view } = session.getSnapshot();
    if (view?.firstTurn === first && hiddenIn(storage).id !== MINE.id) return seed;
  }
  throw new Error("No seed gives the first turn to that side");
}

interface Options extends Partial<GameSessionOptions> {
  storage?: MemoryStorage;
  small?: boolean;
  first?: "player" | "rival";
}

/** Tests on small screens match every query but reduced motion. */
export function stubScreen(small: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: small && !query.includes("reduced-motion"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** So the board uses its version without WebGL. jsdom would only print a warning. */
const hideWebGL = () => vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

export async function openApp({ small = false, first = "player", ...options }: Options = {}) {
  stubScreen(small);
  hideWebGL();
  const language: Language = options.language ?? "en";
  const storage = options.storage ?? new MemoryStorage();
  const session = newSession({
    rival: plainRival(),
    random: createSeededRandom(await seedFor(first)),
    ...options,
    language,
    storage,
  });
  const user = userEvent.setup();
  const view = render(<GameApp session={session} i18n={createI18n(language)} />);
  return { ...view, session, storage, user };
}

/** From home to the first turn, by hand. */
export async function openGame(options: Options = {}) {
  const app = await openApp(options);
  await app.user.click(screen.getByRole("button", { name: /Play against the AI/ }));
  await app.user.click(await card(MINE.name));
  await app.user.click(button("Play with this character"));
  return app;
}

export const button = (name: string | RegExp) => screen.getByRole("button", { name });
export const card = async (name: string) =>
  within(await screen.findByRole("group", { name: "Your cards" })).getByRole("button", {
    name: new RegExp(`^${name}, `),
  });

export async function send(user: ReturnType<typeof userEvent.setup>, field: string, text: string) {
  await user.type(await screen.findByRole("textbox", { name: field }), `${text}{Enter}`);
}

/** Read from the save, because nothing in the page may tell. */
export function hiddenIn(storage: MemoryStorage) {
  const [text = ""] = storage.items.values();
  const save = JSON.parse(text) as { game: { sides: { rival: { secret: string } } } };
  return CAST.find(({ id }) => id === save.game.sides.rival.secret)!;
}

export const someoneElse = (storage: MemoryStorage) =>
  CAST.find(({ id }) => id !== hiddenIn(storage).id && id !== MINE.id)!;
