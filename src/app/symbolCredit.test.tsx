import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const credit = vi.hoisted(() => ({ usesSymbolFiles: true }));
vi.mock("../scene/symbolCredit", async (original) => ({
  ...(await original<typeof import("../scene/symbolCredit")>()),
  get usesSymbolFiles() {
    return credit.usesSymbolFiles;
  },
}));

const { openApp } = await import("./testing");

beforeEach(() => void (credit.usesSymbolFiles = true));
afterEach(() => vi.unstubAllGlobals());

const footer = () => screen.getByRole("contentinfo");

describe("the credit of the element symbols", () => {
  it("names the author, with a link, when their files are used", async () => {
    await openApp();
    expect(footer()).toHaveTextContent("Element symbols: JorMxDos on DeviantArt");
    expect(within(footer()).getByRole("link", { name: "JorMxDos on DeviantArt" })).toHaveAttribute(
      "href",
      "https://www.deviantart.com/jormxdos",
    );
  });

  it("isn't there when the game shows its own symbols", async () => {
    credit.usesSymbolFiles = false;
    await openApp();
    expect(footer()).not.toHaveTextContent("JorMxDos");
  });
});
