import { describe, expect, it } from "vitest";
import { accountOf } from "../records";
import { enterAsGuest, guestIn } from "./index";

/** What the browser sends back after a `Set-Cookie`. */
const cookieOf = (setCookie: string) => setCookie.split(";", 1)[0]!;
const secretOf = (setCookie: string) => cookieOf(setCookie).split("=")[1]!;

describe.each([
  ["with https", true, "__Host-guest"],
  ["with http, on this computer", false, "guest"],
])("a guest %s", (_how, isHttps, NAME) => {
  const enter = (cookies?: string) => enterAsGuest(cookies, isHttps);
  const find = (cookies?: string) => guestIn(cookies, isHttps);

  it("is recognized later by the cookie, with an id that doesn't have the secret and isn't the one of an account", () => {
    const { person, setCookie } = enter();

    expect(find(`theme=dark; ${cookieOf(setCookie)}`)).toEqual(person);
    expect(secretOf(setCookie).length).toBeGreaterThanOrEqual(22);
    expect(person.id).not.toContain(secretOf(setCookie));
    expect(person).toEqual({ id: expect.stringMatching(/^[\w-]{43}$/) as string, account: null });
    expect(accountOf(person.id)).toBeNull();
  });

  it("stays the same person when they enter again, and is another one in another browser", () => {
    const first = enter();

    expect(enter(cookieOf(first.setCookie)).person).toEqual(first.person);
    expect(cookieOf(enter(cookieOf(first.setCookie)).setCookie)).toBe(cookieOf(first.setCookie));
    expect(enter().person).not.toEqual(first.person);
  });

  it("has a cookie that scripts and other sites can't use, and that needs https if the page has it", () => {
    const [cookie, ...attributes] = enter().setCookie.split("; ");

    expect(cookie).toMatch(new RegExp(`^${NAME}=[\\w-]{43}$`));
    // Without a `Domain`, and with this path, the browser accepts the name that starts with "__Host-".
    const always = ["Max-Age=2592000", "Path=/", "HttpOnly", "SameSite=Lax"];
    expect(attributes).toEqual(isHttps ? [...always, "Secure"] : always);
  });

  it("isn't recognized by the name of the other way, which another page could have written", () => {
    const other = isHttps ? "guest" : "__Host-guest";
    const written = `${other}=${"b".repeat(43)}`;
    const { person, setCookie } = enter();

    expect(find(written)).toBeNull();
    expect(find(`${written}; ${cookieOf(setCookie)}`)).toEqual(person);
    expect(cookieOf(enter(written).setCookie)).not.toContain("b".repeat(43));
  });

  it.each([
    ["among others", (cookie: string) => `theme=dark; ${cookie}; lang=es`],
    ["without spaces", (cookie: string) => `theme=dark;${cookie};lang=es`],
    ["with more spaces", (cookie: string) => `  theme=dark ;  ${cookie}  ; lang=es`],
    ["next to a name that only ends the same", (cookie: string) => `not-${NAME}=${"b".repeat(43)}; ${cookie}`],
    ["after one that isn't valid", (cookie: string) => `${NAME}=short; ${cookie}`],
  ])("is found %s", (_where, header) => {
    const { person, setCookie } = enter();

    expect(find(header(cookieOf(setCookie)))).toEqual(person);
  });

  it("is the first one if the cookie is repeated", () => {
    const [first, second] = [enter(), enter()];

    const header = [first, second].map(({ setCookie }) => cookieOf(setCookie)).join("; ");

    expect(find(header)).toEqual(first.person);
  });

  const valid = "a".repeat(43);
  it.each([
    undefined,
    "",
    NAME,
    `${NAME}=`,
    `${NAME}=account:1`,
    `${NAME}=${valid.slice(1)}`,
    `${NAME}=${valid}a`,
    `${NAME}=${valid.slice(1)}!`,
    `${NAME}="${valid}"`,
    `${NAME}=${valid} b`,
    `not-${NAME}=${valid}`,
    `not ${NAME}=${valid}`,
    `${NAME.replace("guest", "Guest")}=${valid}`,
    `other=${NAME}=${valid}`,
  ])("is nobody with the cookies %j", (cookies) => {
    expect(find(cookies)).toBeNull();
  });
});
