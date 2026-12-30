/** The endings of an address without a path. With any ending, "old.he" would be one. */
const ENDINGS = ["com", "net", "org", "io", "gg", "tv", "app", "dev", "xyz", "link", "info", "ly"];

/*
 * People often forget the space after a dot, as in "Sim.Com certeza". So an ending with only its first letter
 * in upper case starts a sentence.
 */
const LINKS = [
  /https?:\/\//i,
  // Not in "Awww. How cute".
  /(?<![\p{L}\p{N}])www\.[\p{L}\p{N}]/iu,
  // With a path, such as "t.me/abc".
  /[\p{L}\p{N}-]\.(?:[a-z]{2,}|[A-Z]{2,})\/\S/u,
  new RegExp(`[\\p{L}\\p{N}-]\\.(?:${[...ENDINGS, ...ENDINGS.map((ending) => ending.toUpperCase())].join("|")})(?![\\p{L}\\p{N}])`, "u"),
];

export const hasLink = (text: string): boolean => LINKS.some((link) => link.test(text));
