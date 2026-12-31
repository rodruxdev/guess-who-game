import { createHash, randomBytes } from "node:crypto";

export interface Account {
  readonly id: string;
  /** Null if they have none. Only for themselves: a friend sees their nickname. */
  readonly name: string | null;
}

export interface Person {
  /** What the rest of the server and Redis know them by. */
  readonly id: string;
  /** Null for a guest. */
  readonly account: Account | null;
}

const SECRET_BYTES = 32;
/** In seconds: 30 days. Each new game starts it again. */
const MAX_AGE = 30 * 24 * 60 * 60;

/** With "__Host-", the browser refuses this cookie from another subdomain. It only accepts that name with https. */
const nameOf = (isHttps: boolean) => (isHttps ? "__Host-guest" : "guest");

/** Only a value that `randomBytes` could give: 32 bytes are 43 characters. */
const secretIn = (cookies = "", isHttps: boolean) =>
  new RegExp(`(?:^|;) *${nameOf(isHttps)}=([\\w-]{43}) *(?:;|$)`).exec(cookies)?.[1];

/** The rest of the server and Redis only have this, so nobody can enter with what they see there. */
const personWith = (secret: string): Person => ({
  id: createHash("sha256").update(secret).digest("base64url"),
  account: null,
});

/** The guest of a `Cookie` header: whoever has the secret of the cookie is that person. Null without one. */
export function guestIn(cookies: string | undefined, isHttps: boolean): Person | null {
  const secret = secretIn(cookies, isHttps);
  return secret === undefined ? null : personWith(secret);
}

/** The same guest, or a new one, with the `Set-Cookie` that makes the browser remember them. */
export function enterAsGuest(cookies: string | undefined, isHttps: boolean): { person: Person; setCookie: string } {
  const secret = secretIn(cookies, isHttps) ?? randomBytes(SECRET_BYTES).toString("base64url");
  const attributes = `Max-Age=${MAX_AGE}; Path=/; HttpOnly; SameSite=Lax${isHttps ? "; Secure" : ""}`;
  return { person: personWith(secret), setCookie: `${nameOf(isHttps)}=${secret}; ${attributes}` };
}
