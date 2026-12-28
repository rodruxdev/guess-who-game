import type { Character, CharacterSetAdapter } from "@whox-that/core/characters";

/**
 * Looks up the pictures of some cards and passes the cards on to `show`. A failure
 * is only reported: cards without a picture show the character's name.
 */
export async function loadPictures(
  adapter: CharacterSetAdapter,
  cards: readonly Character[],
  report: (code: "pictures_not_loaded") => void,
  show: (loaded: readonly Character[]) => void,
): Promise<void> {
  try {
    const { characters, failures } = await adapter.resolvePictures(cards);
    if (failures.length > 0) report("pictures_not_loaded");
    show(characters);
  } catch {
    report("pictures_not_loaded");
  }
}

/** The same cards, with the pictures that were loaded. The others keep what they had. */
export function withPictures(
  cards: readonly Character[],
  loaded: readonly Character[],
): readonly Character[] {
  const pictures = new Map(loaded.map(({ id, pictureUrl }) => [id, pictureUrl]));
  return cards.map((card) => ({ ...card, pictureUrl: pictures.get(card.id) ?? card.pictureUrl }));
}
