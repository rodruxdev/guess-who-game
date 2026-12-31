import { type Character, type CharacterSetAdapter, drawCharacters } from "@whox-that/core/characters";
import { CHARACTER_COUNT } from "@whox-that/core/game";
import type { Log } from "./log";

/** The source of the pictures is a free service, so we don't insist. */
const TRY_AGAIN_MS = 10 * 60_000;

export interface CardsOptions {
  readonly adapter: CharacterSetAdapter;
  readonly now: () => number;
  readonly random: () => number;
  readonly log: Log;
}

/** The characters, and the links of their pictures as they arrive. Nothing here waits for a picture. */
export function createCards({ adapter, now, random, log }: CardsOptions) {
  const pool = adapter.loadSet().then(({ characters }) => characters);
  const links = new Map<string, string>();
  let missing: readonly Character[] = [];
  let nextTryAt = 0;

  async function loadPictures(): Promise<void> {
    if (missing.length === 0 || now() < nextTryAt) return;
    nextTryAt = now() + TRY_AGAIN_MS;
    try {
      const { characters, failures } = await adapter.resolvePictures(missing);
      for (const { id, pictureUrl } of characters) if (pictureUrl !== null) links.set(id, pictureUrl);
      // The other reasons would be the same the next time.
      const toRepeat = failures.filter(({ reason }) => reason === "request-failed");
      missing = missing.filter(({ id }) => toRepeat.some(({ characterId }) => characterId === id));
      if (failures.length > 0) notLoaded(failures.length);
    } catch {
      notLoaded(missing.length);
    }
  }
  const notLoaded = (cards: number) =>
    log.error({ reason: "pictures_not_loaded", cards }, "Some cards have no picture");

  void pool.then((characters) => {
    missing = characters;
    return loadPictures();
  });

  /** The same cards, with the links that have arrived. The others keep what they had. */
  const withPictures = (cards: readonly Character[]): readonly Character[] =>
    cards.map((card) => ({ ...card, pictureUrl: links.get(card.id) ?? card.pictureUrl }));

  return {
    async draw(): Promise<readonly Character[]> {
      const characters = await pool;
      void loadPictures();
      return withPictures(drawCharacters(characters, CHARACTER_COUNT, random));
    },
    withPictures,
  };
}

export type Cards = ReturnType<typeof createCards>;
