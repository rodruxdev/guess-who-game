import type { Accounts } from "./accounts";
import { enterAsGuest, guestIn, type Person } from "./guests";

/** Who sends a request. */
export interface Visitor<Who extends Person | null = Person | null> {
  readonly person: Who;
  /** Each `Set-Cookie` that the answer needs. */
  readonly setCookies: readonly string[];
}

/**
 * Knows who sends a request from its `Cookie` header. With both cookies, the account wins. Both methods fail if
 * SQLite can't tell whose session it is: as a guest, that person would lose their game.
 */
export interface Players {
  /** Null for someone new. Whoever can't send `setCookies` to the browser can't renew its session either. */
  recognize(cookies: string | undefined, canRenew: boolean): Promise<Visitor>;
  /** The same person, or a new guest, whom the browser will remember. */
  enter(cookies: string | undefined): Promise<Visitor<Person> & { readonly isNew: boolean }>;
}

/** Without `accounts`, everyone is a guest. `isHttps` is for the address that people see. */
export function createPlayers(accounts: Pick<Accounts, "recognize"> | null, isHttps: boolean): Players {
  const withAccount = (cookies: string | undefined, canRenew: boolean): Promise<Visitor> =>
    accounts ? accounts.recognize(cookies, canRenew) : Promise.resolve({ person: null, setCookies: [] });

  return {
    async recognize(cookies, canRenew) {
      const { person, setCookies } = await withAccount(cookies, canRenew);
      return { person: person ?? guestIn(cookies, isHttps), setCookies };
    },

    async enter(cookies) {
      const { person, setCookies } = await withAccount(cookies, true);
      if (person) return { person, setCookies, isNew: false };
      const guest = enterAsGuest(cookies, isHttps);
      const isNew = guestIn(cookies, isHttps) === null;
      return { person: guest.person, setCookies: [...setCookies, guest.setCookie], isNew };
    },
  };
}
