import type { IncomingHttpHeaders } from "node:http";

/**
 * False if a page of another address sent the request. `SameSite` keeps the cookie from other sites,
 * but not from another port or subdomain of this one, and a page there could act as the person.
 * Programs that aren't a browser send no `Origin`.
 */
export function isSameHost({ origin, host }: IncomingHttpHeaders): boolean {
  if (origin === undefined) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}
