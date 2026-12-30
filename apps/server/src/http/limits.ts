import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";

/** At most `max` with this name in these seconds, which start with the first one. */
export interface Counter {
  readonly name: string;
  readonly max: number;
  readonly seconds: number;
}

/** Counts what people do, for all the servers together. */
export interface Limits {
  /** Counts one more in each of these. False if one of them is full, and then none of them counts it. */
  take(...counters: readonly Counter[]): Promise<boolean>;
  /** How many this name has now. */
  used(name: string): Promise<number>;
  /** Counts one less in each of these. If the time of one is over, there is nothing to give back. */
  giveBack(names: readonly string[]): Promise<void>;
}

/** What a person does, and at most how often: each person, and everybody in their home. */
export interface Limit {
  readonly name: string;
  readonly person: number;
  readonly network: number;
}
/** New games, new rooms and joins, because each one uses memory of Redis. */
export const ENTERING: Limit = { name: "enter", person: 30, network: 120 };
/** Only joins, because the code is all that protects a room. */
export const JOINING: Limit = { name: "join", person: 20, network: 60 };
/** The links to sign in, because each one sends an email. */
export const LINKS: Limit = { name: "link", person: 5, network: 20 };
/** So nobody fills the inbox of another person. */
const LINKS_OF_EMAIL = 3;
/** The trips to Google or GitHub, because each one is saved until the person comes back. */
export const TRIPS: Limit = { name: "trip", person: 20, network: 60 };
const SECONDS = 10 * 60;

/** A part of the internet that counts together. */
export interface Network {
  readonly network: string;
  /** Its limit is so many times the one of a home. */
  readonly times: number;
}

/**
 * The networks of an address. An IPv4 has one. An IPv6 has two: a home has all the addresses that start with the
 * same 64 bits. But somebody can easily have many of those, and then they usually share the first 48 bits.
 */
export function networksOf(address: string): readonly Network[] {
  const home = (network: string) => ({ network, times: 1 });
  // Such as "fe80::1%eth0".
  const [ip = ""] = address.split("%", 1);
  if (!isIPv6(ip)) return [home(ip)];
  // A web address always writes an IPv6 in the same way: in lower case, and with an IPv4 inside as two more groups.
  const [start = [], end = []] = new URL(`http://[${ip}]`).hostname
    .slice(1, -1)
    .split("::")
    .map((part) => part.split(":").filter((group) => group !== ""));
  const groups = [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end];
  // An IPv4 written as an IPv6, such as "::ffff:203.0.113.9".
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
    return [home([...Buffer.from(groups.slice(6).map((group) => group.padStart(4, "0")).join(""), "hex")].join("."))];
  }
  return [home(groups.slice(0, 4).join(":")), { network: groups.slice(0, 3).join(":"), times: 5 }];
}

/** With the key, nobody can find an address by trying all of them. */
const hashOf = (key: Buffer, address: string) => createHmac("sha256", key).update(address).digest("base64url");

/**
 * This counter for each network of an address, with a hash instead of the network. `max` is the limit of a home.
 * There is no address when they have already closed the connection.
 */
export const networkCounters = (key: Buffer, address: string | undefined, { name, max, seconds }: Counter): Counter[] =>
  networksOf(address ?? "").map(({ network, times }) => ({
    name: `${name}:${hashOf(key, network)}`,
    max: max * times,
    seconds,
  }));

/** Many services ignore what comes after a "+", so it is the same inbox. */
const inboxOf = (email: string) => email.toLowerCase().replace(/\+.*@/, "@");

/** Says if one more link fits in the inbox of an email address. */
export const createFitsInbox =
  (limits: Limits, key: Buffer) =>
  (email: string): Promise<boolean> =>
    limits.take({
      name: `${LINKS.name}:email:${hashOf(key, inboxOf(email))}`,
      max: LINKS_OF_EMAIL,
      seconds: SECONDS,
    });

/** Says if a person fits in all these limits. If not, they count in none of them. */
export const createFits =
  (limits: Limits, networksKey: Buffer) =>
  (personId: string | undefined, address: string | undefined, ...wanted: readonly Limit[]): Promise<boolean> =>
    limits.take(
      ...wanted.flatMap(({ name, person, network }) => [
        // Without a cookie, they are somebody new each time.
        ...(personId === undefined ? [] : [{ name: `${name}:person:${personId}`, max: person, seconds: SECONDS }]),
        ...networkCounters(networksKey, address, { name: `${name}:network`, max: network, seconds: SECONDS }),
      ]),
    );
