import { describe, expect, it } from "vitest";

/** The pages and the styles, as they are written. The browser tests check what a real browser asks for. */
const FILES = import.meta.glob<string>(["../index.html", "../{privacy,parents}/index.html", "./**/*.css"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("the pages and the styles", () => {
  it("are all here", () => {
    expect(Object.keys(FILES).sort()).toEqual([
      "../index.html",
      "../parents/index.html",
      "../privacy/index.html",
      "./fonts.css",
      "./index.css",
      "./scene/scene.css",
    ]);
  });

  // Each site that a page asks learns the address of the person.
  it.each(Object.entries(FILES))("ask no other site for anything: %s", (_name, text) => {
    expect(text.trim()).not.toBe("");
    expect(text).not.toMatch(/(https?:)?\/\/\w/);
  });

  it("have the font of the game, with the same weights and letters as always", () => {
    const fonts = FILES["./fonts.css"]!.match(/@font-face \{[^}]+\}/g) ?? [];
    const read = (rule: string, name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(rule)?.[1];

    expect(fonts.map((rule) => [read(rule, "font-weight"), read(rule, "src")])).toEqual(
      ["500", "600"].flatMap((weight) =>
        ["latin-ext", "latin"].map((letters) => [
          weight,
          `url("@fontsource/chakra-petch/files/chakra-petch-${letters}-${weight}-normal.woff2") format("woff2")`,
        ]),
      ),
    );
    for (const rule of fonts) {
      expect(read(rule, "font-family")).toBe('"Chakra Petch"');
      // The text can be read before the font arrives.
      expect(read(rule, "font-display")).toBe("swap");
      // Or a browser would take both files of each weight.
      expect(read(rule, "unicode-range")).toMatch(/^U\+0(000-00FF|100-02BA),/);
    }
  });
});
