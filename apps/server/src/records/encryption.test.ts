import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { decrypt, encrypt } from "./encryption";

const KEY = randomBytes(32);
const ID = "1b9d/player";
const TEXT = "¿Es calvo? 🦁";

const bytesOf = (encrypted: string) => Buffer.from(encrypted, "base64");

it("gives the same text back, and without the key it can't be seen", () => {
  const encrypted = encrypt(KEY, ID, TEXT);

  expect(decrypt(KEY, ID, encrypted)).toBe(TEXT);
  expect(bytesOf(encrypted).toString()).not.toContain("calvo");
});

it("never writes the same text in the same way", () => {
  expect(encrypt(KEY, ID, TEXT)).not.toBe(encrypt(KEY, ID, TEXT));
});

it("fails with another key, or with the id of another report", () => {
  const encrypted = encrypt(KEY, ID, TEXT);

  expect(() => decrypt(randomBytes(32), ID, encrypted)).toThrow();
  expect(() => decrypt(KEY, "1b9d/rival", encrypted)).toThrow();
});

it.each([
  ["IV", 0],
  ["tag", 12],
  ["text", 28],
])("fails if one byte of the %s was changed", (_where, position) => {
  const bytes = bytesOf(encrypt(KEY, ID, TEXT));
  bytes.writeUInt8(bytes.readUInt8(position) ^ 1, position);

  expect(() => decrypt(KEY, ID, bytes.toString("base64"))).toThrow();
});

it("fails if a part is missing, also of the tag", () => {
  const bytes = bytesOf(encrypt(KEY, ID, TEXT));

  for (const length of [0, 16, bytes.length - 1]) {
    expect(() => decrypt(KEY, ID, bytes.subarray(0, length).toString("base64"))).toThrow();
  }
});
