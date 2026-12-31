import { createHmac } from "node:crypto";

/**
 * The code that we save in the place of an email. It is always the same for an email, so a person finds their account
 * again. With the key, nobody can find the email by trying many of them. Better Auth wants the form of an email in lower
 * case, and no real one ends in "invalid".
 */
export const createEmailCode =
  (key: Buffer) =>
  (email: string): string =>
    `${createHmac("sha256", key).update(email.trim().toLowerCase()).digest("hex")}@code.invalid`;
