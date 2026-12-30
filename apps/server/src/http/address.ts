import type { IncomingMessage } from "node:http";

/**
 * The address of who sent a request, as Fastify works it out, for the requests that don't go through it. Anybody
 * can write addresses in the header, but each proxy of ours adds one at the end.
 */
export function addressOf({ socket, headers }: IncomingMessage, proxies: number): string {
  const written = String(headers["x-forwarded-for"] ?? "").split(",").map((address) => address.trim());
  const addresses = [socket.remoteAddress ?? "", ...written.filter((address) => address !== "").reverse()];
  return addresses[Math.min(proxies, addresses.length - 1)] ?? "";
}
