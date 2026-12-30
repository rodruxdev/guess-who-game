import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";

/** Counts what people do, for all the servers together. */
export interface Limits {
  /** Counts one more with this name. False if there are already `max` in these seconds, which start with the first one. */
  take(name: string, max: number, seconds: number): Promise<boolean>;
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

/** Says if a person fits in the limits. With the key, nobody can find a network by trying all of them. */
export const createFits =
  (limits: Limits, networksKey: Buffer) =>
  async (personId: string | undefined, address: string | undefined, ...wanted: readonly Limit[]): Promise<boolean> => {
    // There is no address when they have already closed the connection.
    const network = createHmac("sha256", networksKey).update(networkOf(address ?? "")).digest("base64url");
    for (const { name, ...max } of wanted) {
      // Without a cookie, they are somebody new each time.
      if (personId !== undefined && !(await limits.take(`${name}:person:${personId}`, max.person, SECONDS))) return false;
      if (!(await limits.take(`${name}:network:${network}`, max.network, SECONDS))) return false;
    }
    return true;
  };
