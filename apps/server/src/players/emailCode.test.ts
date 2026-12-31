import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { createEmailCode } from "./emailCode";

const KEY = Buffer.alloc(32, "k");
const ANA = "ana@example.com";
const codeOf = createEmailCode(KEY);

it("never changes, or nobody could find their account again", () => {
  // From `openssl dgst -sha256 -mac HMAC`.
  expect(codeOf(ANA)).toBe("ee715d102aea93a80cf5b2e572a1c65774ea931a0111fe909c21fabc42908c08@code.invalid");
});

it("is the same with capital letters and spaces around, and another one for anybody else", () => {
  expect(codeOf(" Ana@Example.COM\n")).toBe(codeOf(ANA));
  expect(codeOf("ben@example.com")).not.toBe(codeOf(ANA));
});

it("can't be found without the key", () => {
  expect(createEmailCode(Buffer.alloc(32, "x"))(ANA)).not.toBe(codeOf(ANA));
  expect(codeOf(ANA)).not.toContain(createHash("sha256").update(ANA).digest("hex"));
});
