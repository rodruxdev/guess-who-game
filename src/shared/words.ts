/** Lowercase words without accents or punctuation, padded so whole words can be matched. */
export function toWords(text: string): string {
  const words = text
    .normalize("NFKD")
    .toLowerCase()
    // Accents, and invisible characters that could split a name in two.
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return ` ${words} `;
}
