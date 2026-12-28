import { toWords } from "../shared";

export const hasWords = (text: string): boolean => toWords(text).trim() !== "";

/** Whether the text contains any of the names, ignoring case and accents. */
export function mentions(text: string, names: readonly string[]): boolean {
  const words = toWords(text);
  return names.some((name) => words.includes(toWords(name)));
}
