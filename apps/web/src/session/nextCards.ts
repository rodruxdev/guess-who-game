import { type Character, type CharacterSetAdapter, drawCharacters } from "@whox-that/core/characters";
import { CHARACTER_COUNT } from "@whox-that/core/game";
import { loadPictures } from "./pictures";

/** The 24 cards of one game. */
export interface Deck {
  /** They keep getting pictures, also after a game takes them. */
  readonly characters: readonly Character[];
  /** Settles when no more pictures will arrive. */
  readonly pictures: Promise<void>;
}

/** Draws the cards of the next game and loads their pictures. It knows nothing about games. */
export interface NextCards {
  /** The cards drawn so far. Empty while there are none. */
  readonly characters: readonly Character[];
  /** Draws the cards now, and lets `drawAhead` do the same after each game. */
  prepare(): void;
  /**
   * So the board always has someone on it. Does nothing before `prepare`. A failure
   * is only reported: it shows up when a game needs the cards.
   */
  drawAhead(): void;
  /** Draws once, however many times it is called. Null if the cards didn't load. */
  draw(): Promise<Deck | null>;
  /** A game has the cards now, so the next draw gives others. */
  markAsTaken(): void;
}

export interface NextCardsOptions {
  readonly adapter: CharacterSetAdapter;
  readonly random: () => number;
  readonly report: (code: "cards_not_loaded" | "pictures_not_loaded") => void;
  /** Told when `characters` may have changed by itself. */
  readonly onChange: () => void;
}

export function createNextCards({
  adapter,
  random,
  report,
  onChange,
}: NextCardsOptions): NextCards {
  let deck: Deck | null = null;
  let drawing: Promise<Deck | null> | null = null;
  let isPrepared = false;

  async function drawDeck(): Promise<Deck | null> {
    try {
      const { characters } = await adapter.loadSet();
      const drawn = {
        characters: drawCharacters(characters, CHARACTER_COUNT, random) as readonly Character[],
        pictures: Promise.resolve(),
      };
      deck = drawn;
      drawn.pictures = loadPictures(adapter, drawn.characters, report, (loaded) => {
        drawn.characters = loaded;
        if (deck === drawn) onChange();
      });
      return drawn;
    } catch {
      drawing = null;
      report("cards_not_loaded");
      return null;
    }
  }

  function draw(): Promise<Deck | null> {
    drawing ??= drawDeck();
    return drawing;
  }

  function drawAhead(): void {
    if (!isPrepared) return;
    void draw().then((drawn) => {
      if (drawn) onChange();
    });
  }

  return {
    get characters() {
      return deck?.characters ?? [];
    },
    prepare() {
      isPrepared = true;
      drawAhead();
    },
    drawAhead,
    draw,
    markAsTaken() {
      deck = null;
      drawing = null;
    },
  };
}
