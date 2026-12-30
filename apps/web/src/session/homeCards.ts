import { type Character, type CharacterSetAdapter, drawCharacters } from "@whox-that/core/characters";
import { CHARACTER_COUNT } from "@whox-that/core/game";

export interface HomeCardsOptions {
  readonly adapter: CharacterSetAdapter;
  /** Numbers in [0, 1). */
  readonly random: () => number;
  readonly report: (code: "cards_not_loaded" | "pictures_not_loaded") => void;
  readonly onChange: () => void;
}

/** The cards on the board of the home screen. They are only decoration: the server draws the ones of each game. */
export function createHomeCards({ adapter, random, report, onChange }: HomeCardsOptions) {
  let cards: readonly Character[] = [];
  let isDrawn = false;

  function show(next: readonly Character[]): void {
    cards = next;
    onChange();
  }

  return {
    /** Empty until they are there. */
    get cards() {
      return cards;
    },

    /** Only once, unless it failed. Never fails: without the cards the board is empty, and without pictures it has names. */
    async draw(): Promise<void> {
      if (isDrawn) return;
      isDrawn = true;
      try {
        const { characters } = await adapter.loadSet();
        show(drawCharacters(characters, CHARACTER_COUNT, random));
      } catch {
        isDrawn = false;
        return report("cards_not_loaded");
      }
      try {
        const { characters, failures } = await adapter.resolvePictures(cards);
        if (failures.length > 0) report("pictures_not_loaded");
        show(characters);
      } catch {
        report("pictures_not_loaded");
      }
    },
  };
}
