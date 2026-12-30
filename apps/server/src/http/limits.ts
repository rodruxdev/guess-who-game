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

/** What a person does, and at most how often: each person, and everybody in their network. */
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

/** An IPv4, or the first half of an IPv6, because a home has all the addresses that start with it. */
export function networkOf(address: string): string {
  // Such as "fe80::1%eth0".
  const [ip = ""] = address.split("%", 1);
  if (!isIPv6(ip)) return ip;
  // A web address always writes an IPv6 in the same way: in lower case, and with an IPv4 inside as two more groups.
  const [start = [], end = []] = new URL(`http://[${ip}]`).hostname
    .slice(1, -1)
    .split("::")
    .map((part) => part.split(":").filter((group) => group !== ""));
  const groups = [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end];
  // An IPv4 written as an IPv6, such as "::ffff:203.0.113.9".
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
    return [...Buffer.from(groups.slice(6).map((group) => group.padStart(4, "0")).join(""), "hex")].join(".");
  }
  return groups.slice(0, 4).join(":");
}

/** With the key, nobody can find an address by trying all of them. */
const hashOf = (key: Buffer, address: string) => createHmac("sha256", key).update(address).digest("base64url");

/** What Redis has instead of a network. There is no address when they have already closed the connection. */
export const networkHash = (key: Buffer, address: string | undefined) => hashOf(key, networkOf(address ?? ""));

/** Says if one more link fits in the inbox of an email address. */
export const createFitsInbox =
  (limits: Limits, key: Buffer) =>
  (email: string): Promise<boolean> =>
    limits.take({
      name: `${LINKS.name}:email:${hashOf(key, email.toLowerCase())}`,
      max: LINKS_OF_EMAIL,
      seconds: SECONDS,
    });

/** Says if a person fits in the limits. */
export const createFits =
  (limits: Limits, networksKey: Buffer) =>
  async (personId: string | undefined, address: string | undefined, ...wanted: readonly Limit[]): Promise<boolean> => {
    const take = (name: string, max: number) => limits.take({ name, max, seconds: SECONDS });
    const network = networkHash(networksKey, address);
    for (const { name, ...max } of wanted) {
      // Without a cookie, they are somebody new each time.
      if (personId !== undefined && !(await take(`${name}:person:${personId}`, max.person))) return false;
      if (!(await take(`${name}:network:${network}`, max.network))) return false;
    }
    return true;
  };
