import { createHmac } from "node:crypto";

/**
 * The code that OpenAI receives for a person, so it can stop one who breaks its rules and not all the others. It is
 * always the same, and means nothing outside this server. With the key, nobody can find the id by trying them.
 */
export const createPersonCode =
  (key: Buffer) =>
  (personId: string): string =>
    createHmac("sha256", key).update(personId).digest("base64url");
