import { expect, it } from "vitest";
import { readOptions } from "./options";

it("connects by default to the address of dev:server, as the same person", () => {
  expect(readOptions([])).toEqual({ server: "http://127.0.0.1:3000", cookieFile: "whox-that-127-0-0-1-3000-me" });
});

it("keeps apart the people, and the servers", () => {
  expect(readOptions(["--as", "friend", "--server", "https://game.test/path"])).toEqual({
    server: "https://game.test",
    cookieFile: "whox-that-game-test-friend",
  });
});

it.each([
  [["--as", "../me"], /^--as must/],
  [["--as", ""], /^--as must/],
  [["--server", "localhost:3000"], /^--server must/],
  [["--server", "here"], /^--server must/],
  [["--color"], /--color/],
])("refuses %j", (args, reason) => {
  expect(() => readOptions(args)).toThrow(reason);
});
