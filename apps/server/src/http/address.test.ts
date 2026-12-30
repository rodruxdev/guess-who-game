import { expect, it } from "vitest";
import { addressOf } from "./address";
import { createApp } from "./app";

it.each([0, 1, 2, 9])("with %i proxies, the address is the one that Fastify gives", async (proxies) => {
  const app = createApp({ logLevel: "silent", parts: {}, proxies });
  app.get("/address", ({ ip, raw }) => ({ ip, address: addressOf(raw, proxies) }));

  const seen = [];
  for (const header of [undefined, "203.0.113.1", "203.0.113.1, 198.51.100.7", " 2001:db8::1 ,198.51.100.7,192.0.2.1 "]) {
    const headers = header === undefined ? {} : { "x-forwarded-for": header };
    const { ip, address } = (await app.inject({ url: "/address", headers })).json<{ ip: string; address: string }>();
    expect(address).toBe(ip);
    seen.push(address);
  }

  const last = { 0: "127.0.0.1", 1: "192.0.2.1", 2: "198.51.100.7", 9: "2001:db8::1" }[proxies];
  expect(seen.at(-1)).toBe(last);
  await app.close();
});
