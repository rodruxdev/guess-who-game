import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** It also notices any change in what was encrypted. */
const ALGORITHM = "aes-256-gcm";
/** Random for each text, so the same one never looks the same twice. */
const IV_BYTES = 12;
/** What shows a change. */
const TAG_BYTES = 16;
const OPTIONS = { authTagLength: TAG_BYTES };

/** Gives the IV, the tag and the text together, in base64. It only works with this `id`, so nobody can move it to another one. */
export function encrypt(key: Buffer, id: string, text: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, OPTIONS).setAAD(Buffer.from(id));
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

/** Throws if the key or the id are others, or if anything was changed. */
export function decrypt(key: Buffer, id: string, encrypted: string): string {
  const bytes = Buffer.from(encrypted, "base64");
  const iv = bytes.subarray(0, IV_BYTES);
  const tag = bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv, OPTIONS).setAAD(Buffer.from(id)).setAuthTag(tag);
  return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
}
