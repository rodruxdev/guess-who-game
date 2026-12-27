import { describe, expect, it } from "vitest";
import { shapeBox, SYMBOL_URLS, symbolPicture, symbolUrls } from "./symbolFiles";

const picture = (width: number, height: number, isVisible: (x: number, y: number) => boolean) => {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    pixels[i * 4 + 3] = isVisible(i % width, Math.floor(i / width)) ? 255 : 0;
  }
  return pixels;
};

describe("symbol files", () => {
  it("are matched to an element by name, and other files are ignored", () => {
    expect(
      symbolUrls({ "./symbol-files/water.png": "/a.png", "./symbol-files/fire.svg": "/b.svg", "./symbol-files/ether.png": "/c.png" }),
    ).toEqual({ water: "/a.png", fire: "/b.svg" });
  });

  it("are optional: without one, the game keeps its own symbol", () => {
    expect(SYMBOL_URLS).toEqual({});
    expect(symbolPicture("water", "#fff")).toBeNull();
  });

  it("are cropped to their visible part", () => {
    const pixels = picture(10, 8, (x, y) => x >= 2 && x <= 6 && y >= 3 && y <= 4);
    expect(shapeBox(pixels, 10, 8)).toEqual({ x: 2, y: 3, width: 5, height: 2 });
  });

  it("can't be used when empty or without a transparent background", () => {
    expect(shapeBox(picture(4, 4, () => false), 4, 4)).toBeNull();
    expect(shapeBox(picture(4, 4, () => true), 4, 4)).toBeNull();
  });
});
