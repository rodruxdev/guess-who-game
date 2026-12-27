import type { Character, CharacterSet } from "./character";

export type PictureFailure = {
  characterId: string;
  /** A code for logs and messages. Text from the source is never passed on. */
  reason: "request-failed" | "invalid-response" | "picture-not-allowed";
};

export type ResolvedPictures = {
  /** The same characters in the same order; `pictureUrl` is null on failure. */
  characters: Character[];
  failures: PictureFailure[];
};

/** Converts one source of characters to the common format. */
export interface CharacterSetAdapter {
  /** The whole pool, without contacting the source of the pictures. */
  loadSet(): Promise<CharacterSet>;
  /**
   * Looks up the pictures. Call it only with the characters of the current
   * game. It never rejects because a picture failed.
   */
  resolvePictures(characters: readonly Character[]): Promise<ResolvedPictures>;
}
