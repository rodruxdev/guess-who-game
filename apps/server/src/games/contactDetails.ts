/** 8 digits or more, also with something between them. No number of a normal question is so long. */
const PHONE = /(\d[\s.()+-]*){8}/;
/** An email, or a name such as "@somebody". Not "amig@s", which is a way to write "amigos" and "amigas" together. */
const NAME = /@(?!s\b)\w/;
/** With "://", "www.", a usual ending such as ".com", or a page after a bar, such as "example.app/ana". */
const LINK = /:\/\/|\bwww\.\w|\w\.(com|net|org)\b|\w\.[a-z]{2,}\/\w/i;

/**
 * If a text has an email, a phone number, a link or a name of a social network. OpenAI must not receive them, and
 * nobody needs them to play. It isn't perfect: it can't find the name of a person or where they live.
 */
export const hasContactDetails = (text: string): boolean => [PHONE, NAME, LINK].some((pattern) => pattern.test(text));
