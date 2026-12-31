import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { createPersonCode } from "./personCode";

const KEY = Buffer.alloc(32, "k");
const ANA = "account:ana";
const codeOf = createPersonCode(KEY);

it("is always the same for a person, and another one for anybody else", () => {
  expect(codeOf(ANA)).toBe(createPersonCode(KEY)(ANA));
  expect(codeOf("account:ben")).not.toBe(codeOf(ANA));
});

it("fits in what OpenAI accepts, and doesn't show the id", () => {
  // OpenAI takes 128 characters at most.
  expect(codeOf(ANA)).toMatch(/^[\w-]{43}$/);
  expect(codeOf(ANA)).not.toContain("ana");
});

it("can't be found without the key", () => {
  expect(createPersonCode(Buffer.alloc(32, "x"))(ANA)).not.toBe(codeOf(ANA));
  expect(createHash("sha256").update(ANA).digest("base64url")).not.toBe(codeOf(ANA));
});
