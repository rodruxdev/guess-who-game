import { createAvatarAdapter } from "@whox-that/core/characters";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pagePolicy } from "../policy";

const FILES = import.meta.glob<string>(["../nginx.conf", "../vite.config.ts", "./{main,pages}.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** What the build writes at the start of each page. */
const [meta, ...others] = pagePolicy().transformIndexHtml();
const policy = Object.fromEntries(
  meta!.attrs.content.split("; ").map((rule) => {
    const [name = "", ...allowed] = rule.split(" ");
    return [name, allowed];
  }),
);

afterEach(() => vi.unstubAllGlobals());

describe("the policy of the pages", () => {
  it("is in every page of the build, before anything that it has to stop", () => {
    expect(FILES["../vite.config.ts"]).toMatch(/plugins: \[.*pagePolicy\(\).*\]/);
    expect(others).toEqual([]);
    expect(meta).toMatchObject({ tag: "meta", injectTo: "head-prepend", attrs: { "http-equiv": "Content-Security-Policy" } });
  });

  it("only allows our own files, our server and the two sites of the pictures", () => {
    expect(policy).toEqual({
      "default-src": ["'none'"],
      "script-src": ["'self'"],
      "style-src": ["'self'"],
      "font-src": ["'self'"],
      "img-src": ["'self'", "https://vignette.wikia.nocookie.net"],
      "connect-src": ["'self'", "https://last-airbender-api.fly.dev"],
      "base-uri": ["'none'"],
      "form-action": ["'none'"],
    });
  });

  it("has the sites that the characters use", async () => {
    const asked = new Set<string>();
    const { characters } = await createAvatarAdapter().loadSet();
    const pictures = characters.map(({ id }) => ({ _id: id, photoUrl: `${policy["img-src"]![1]}/${id}.png` }));
    vi.stubGlobal("fetch", (address: string) => {
      asked.add(new URL(address).origin);
      return Promise.resolve(Response.json(pictures));
    });

    const { failures } = await createAvatarAdapter().resolvePictures(characters);

    // The adapter refuses a picture of another site.
    expect(failures).toEqual([]);
    expect([...asked]).toEqual([policy["connect-src"]![1]]);
  });

  it("isn't broken by zod, which must know it before any schema exists", () => {
    const [first] = FILES["./main.tsx"]!.match(/^import .*$/m) ?? [];
    expect(first).toBe('import "./withoutEval";');
  });
});

describe("nginx", () => {
  /** The headers of the pages and their files, by name. */
  const block = /location \/guess-who-game\/ \{([^]*?)\n {2}\}/.exec(FILES["../nginx.conf"]!)?.[1] ?? "";
  const added = [...block.matchAll(/add_header (\S+) (.+) always;/g)];
  const headers = Object.fromEntries(added.map(([, name = "", value = ""]) => [name, value] as const));

  it("adds what a page can't say about itself", () => {
    expect(headers).toEqual({
      "Content-Security-Policy": `"frame-ancestors 'none'"`,
      "Permissions-Policy": '"camera=(), geolocation=(), microphone=(), payment=(), usb=()"',
      "Referrer-Policy": "strict-origin",
      "Strict-Transport-Security": "$only_with_https",
      "X-Content-Type-Options": "nosniff",
    });
  });

  it("asks for https only to who came by https, and not here", () => {
    expect(FILES["../nginx.conf"]).toMatch(
      /^map \$http_x_forwarded_proto \$only_with_https \{\n {2}https "max-age=31536000";\n\}$/m,
    );
  });

  it("has no other header in a part of the pages, which would take these away", () => {
    // In nginx, a location with one `add_header` forgets the ones of the outside.
    expect(FILES["../nginx.conf"]!.match(/add_header/g)).toHaveLength(Object.keys(headers).length);
  });
});
