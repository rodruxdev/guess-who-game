import { expect, it } from "vitest";
import { hasLink } from "./links";

it.each([
  "http://example",
  "See HTTPS://example.test now",
  "www.example.fun",
  "(WWW.example.fun)",
  "t.me/abc",
  "Look: youtu.be/abc?t=1",
  "BIT.LY/ABC",
  "example.com",
  "write to ana@example.com.",
  "example.com.br",
  "my-page.gg?x=1",
  "página.info",
  "EXAMPLE.ORG",
])("%j has a link", (text) => {
  expect(hasLink(text)).toBe(true);
});

it.each([
  "",
  "Is it bald?",
  "She is old.Is he bald?",
  "Sim.Ele",
  "Sim.Com certeza",
  "Sim.Ele/ela",
  "Es calvo.No tiene barba",
  "old.community",
  "Awww. How cute",
  "awww.how cute",
  "Yes/no",
  "1.5/2",
  "a.k.a. Ana",
  "Hmm... com barba?",
  "http",
])("%j has no link", (text) => {
  expect(hasLink(text)).toBe(false);
});
