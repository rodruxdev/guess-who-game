import { describe, expect, it } from "vitest";
import { accountOf } from "../records";
import { enterAsGuest, guestIn } from "./index";

/** What the browser sends back after a `Set-Cookie`. */
const cookieOf = (setCookie: string) => setCookie.split(";", 1)[0]!;
const secretOf = (setCookie: string) => cookieOf(setCookie).split("=")[1]!;

describe("a guest", () => {
  it("is recognized later by the cookie, with an id that doesn't have the secret and isn't the one of an account", () => {
    const { person, setCookie } = enterAsGuest(undefined, false);

    expect(guestIn(`theme=dark; ${cookieOf(setCookie)}`)).toEqual(person);
    expect(secretOf(setCookie).length).toBeGreaterThanOrEqual(22);
    expect(person.id).not.toContain(secretOf(setCookie));
    expect(person).toEqual({ id: expect.stringMatching(/^[\w-]{43}$/) as string, account: null });
    expect(accountOf(person.id)).toBeNull();
  });

  it("stays the same person when they enter again, and is another one in another browser", () => {
    const first = enterAsGuest(undefined, false);

    expect(enterAsGuest(cookieOf(first.setCookie), false).person).toEqual(first.person);
    expect(cookieOf(enterAsGuest(cookieOf(first.setCookie), false).setCookie)).toBe(cookieOf(first.setCookie));
    expect(enterAsGuest(undefined, false).person).not.toEqual(first.person);
  });

  it("has a cookie that scripts and other sites can't use, and that needs https if the page has it", () => {
    const attributes = (isHttps: boolean) =>
      enterAsGuest(undefined, isHttps).setCookie.split("; ").slice(1).filter((part) => !part.startsWith("Max-Age="));

    expect(attributes(false).sort()).toEqual(["HttpOnly", "Path=/", "SameSite=Lax"]);
    expect(attributes(true).sort()).toEqual(["HttpOnly", "Path=/", "SameSite=Lax", "Secure"]);
  });

  it.each([
    ["among others", (cookie: string) => `theme=dark; ${cookie}; lang=es`],
    ["without spaces", (cookie: string) => `theme=dark;${cookie};lang=es`],
    ["with more spaces", (cookie: string) => `  theme=dark ;  ${cookie}  ; lang=es`],
    ["next to a name that only ends the same", (cookie: string) => `not-guest=${"b".repeat(43)}; ${cookie}`],
    ["after one that isn't valid", (cookie: string) => `guest=short; ${cookie}`],
  ])("is found %s", (_where, header) => {
    const { person, setCookie } = enterAsGuest(undefined, false);

    expect(guestIn(header(cookieOf(setCookie)))).toEqual(person);
  });

  it("is the first one if the cookie is repeated", () => {
    const [first, second] = [enterAsGuest(undefined, false), enterAsGuest(undefined, false)];

    const header = [first, second].map(({ setCookie }) => cookieOf(setCookie)).join("; ");

    expect(guestIn(header)).toEqual(first.person);
  });

  const valid = "a".repeat(43);
  it.each([
    undefined,
    "",
    "guest",
    "guest=",
    "guest=account:1",
    `guest=${valid.slice(1)}`,
    `guest=${valid}a`,
    `guest=${valid.slice(1)}!`,
    `guest="${valid}"`,
    `guest=${valid} b`,
    `not-guest=${valid}`,
    `not guest=${valid}`,
    `Guest=${valid}`,
    `other=guest=${valid}`,
  ])("is nobody with the cookies %j", (cookies) => {
    expect(guestIn(cookies)).toBeNull();
  });
});
