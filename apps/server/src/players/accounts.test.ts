import { afterEach, describe, expect, it, vi } from "vitest";
import { createArchive } from "../data";
import { personOfAccount } from "../records";
import { createAccounts, createPlayers, enterAsGuest } from "./index";
import { cookiesOf, EMAIL_CODE, newAccounts, PUBLIC_URL, readable, REAL_EMAIL, together, withoutCache } from "./testing";

const EMAIL = "ana@example.com";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const APP = { clientId: "id", clientSecret: "SECRET-APP" };

const newGuest = (isHttps = true) => {
  const { person, setCookie } = enterAsGuest(undefined, isHttps);
  return { id: person.id, cookie: setCookie.split(";", 1)[0]! };
};
const reasonOf = ({ headers }: Response) => new URL(headers.get("location")!, PUBLIC_URL).searchParams.get("error");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a link by email", () => {
  it("signs a person in once, and nothing of it is in the logs", async () => {
    const { accounts, sent, logs, ask, open, rowsOf } = await newAccounts();

    const { link } = await ask(EMAIL);
    expect(sent).toEqual([{ email: EMAIL, link, language: "es" }]);
    expect(link).toMatch(/^https:\/\/game\.test\/api\/auth\/magic-link\/verify\?token=/);
    const token = new URL(link).searchParams.get("token")!;
    expect(JSON.stringify(await rowsOf("verifications"))).not.toContain(token);

    const first = await open(link);
    expect([first.status, first.headers.get("location")]).toEqual([302, `${PUBLIC_URL}/play`]);
    for (const setCookie of first.headers.getSetCookie()) {
      expect(setCookie).toMatch(/^__Secure-.*; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
      expect(setCookie).not.toContain("Domain");
    }
    const { person } = await accounts.recognize(cookiesOf(first), true);
    const [row] = await rowsOf("accounts");
    const id = row?.id as string;
    expect(person).toEqual({ id: personOfAccount(id), account: { id, name: null } });
    // All that an account has. Better Auth needs the dates.
    const dates = { created_at: expect.any(Number) as number, updated_at: expect.any(Number) as number };
    expect(row).toEqual({ id, email: expect.stringMatching(EMAIL_CODE) as string, email_verified: 1, name: "", image: null, ...dates });

    const second = await open(link);
    expect(reasonOf(second)).toBe("INVALID_TOKEN");
    expect((await accounts.recognize(cookiesOf(second), true)).person).toBeNull();
    expect(logs).toEqual([{ reason: "INVALID_TOKEN", message: "Somebody couldn't sign in" }]);
  });

  it("never saves the email, also not while it waits, and the browser doesn't get it", async () => {
    const { ask, open, tables } = await newAccounts();
    const expectNoEmail = async ({ headers }: Response) => {
      expect(readable(JSON.stringify(await tables()))).not.toMatch(REAL_EMAIL);
      expect(readable(JSON.stringify([...headers]))).not.toMatch(REAL_EMAIL);
    };

    const { link, response } = await ask("Ana@Example.com");
    const [waiting] = (await tables()).verifications!;
    expect(JSON.parse(waiting!.value as string)).toEqual({ type: "magic-link", email: expect.stringMatching(EMAIL_CODE) as string });
    await expectNoEmail(response);

    const back = await open(link);
    // The cookie that saves asking SQLite has the account in base64, so there the code is.
    expect(readable(cookiesOf(back))).toContain("@code.invalid");
    await expectNoEmail(back);
  });

  it("goes to the email that the person wrote, whatever else the browser says", async () => {
    const { sent, post } = await newAccounts();

    await post("sign-in/magic-link", { email: EMAIL, metadata: { language: "pt", to: "eve@example.com" } });

    expect(sent).toMatchObject([{ email: EMAIL, language: "pt" }]);
  });

  it("starts a new account with another key, but Google still finds the one of before", async () => {
    stubSites();
    const { archive, accounts, signIn, signInWith, rowsOf } = await newAccounts({ google: APP });
    await signIn(EMAIL);
    const { person } = await accounts.recognize(cookiesOf((await signInWith("google")).back), true);
    const later = await newAccounts({ google: APP, database: archive.accounts });

    await later.signIn(EMAIL);

    expect(await rowsOf("accounts")).toHaveLength(2);
    const { back } = await later.signInWith("google");
    expect((await later.accounts.recognize(cookiesOf(back), true)).person?.id).toBe(person?.id);
  });

  it("doesn't work after 10 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { ask, open, rowsOf } = await newAccounts();
    const { link } = await ask(EMAIL);

    vi.advanceTimersByTime(10 * MINUTE + 1_000);

    expect(reasonOf(await open(link))).toBe("INVALID_TOKEN");
    expect(await rowsOf("accounts")).toEqual([]);
  });

  it("isn't sent for another page, and never goes to another site", async () => {
    const { sent, post } = await newAccounts();
    const body = { email: EMAIL, callbackURL: "/", metadata: { language: "en" } };

    const answers = [
      await post("sign-in/magic-link", body, "", "https://other.test"),
      await post("sign-in/magic-link", { ...body, callbackURL: "https://other.test/" }),
      await post("sign-in/magic-link", { ...body, callbackURL: "//other.test/" }),
    ];

    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
    expect(sent).toEqual([]);
  });

  it("fails with the error of the email server", async () => {
    const error = Object.assign(new Error("SECRET"), { code: "EAUTH" });
    const { ask } = await newAccounts({ sendLink: () => Promise.reject(error) });

    await expect(ask(EMAIL)).rejects.toBe(error);
  });
});

describe("the session of an account", () => {
  it("is the same person in two browsers, and saves nothing of them", async () => {
    const { accounts, signIn, rowsOf } = await newAccounts();

    const browsers = [await signIn(EMAIL), await signIn("Ana@Example.com")];

    const [first, second] = await Promise.all(browsers.map((cookies) => accounts.recognize(cookies, true)));
    expect(first?.person).not.toBeNull();
    expect(second?.person).toEqual(first?.person);
    expect(await rowsOf("sessions")).toMatchObject([
      { ip_address: "", user_agent: "" },
      { ip_address: "", user_agent: "" },
    ]);
  });

  it("wins over the cookie of a guest, who is there again when it ends", async () => {
    const guest = newGuest();
    const { accounts, signIn, post } = await newAccounts();
    const players = createPlayers(accounts, true);
    const cookies = await signIn(EMAIL, guest.cookie);
    const both = `${guest.cookie}; ${cookies}`;
    const { person } = await players.recognize(both, true);
    expect(person?.account).not.toBeNull();
    expect(await players.enter(both)).toMatchObject({ person, isNew: false });

    const answer = await post("sign-out", {}, both);

    expect(cookiesOf(answer)).toBe("");
    const ended = `${guest.cookie}; ${withoutCache(cookies)}`;
    expect((await players.recognize(ended, true)).person).toEqual({ id: guest.id, account: null });
    const entered = await players.enter(ended);
    expect(entered).toMatchObject({ person: { id: guest.id }, isNew: false });
    // It also deletes the cookies of the session.
    expect(entered.setCookies.at(-1)).toContain(guest.cookie);
    expect(entered.setCookies.length).toBeGreaterThan(1);
  });

  it("is known for a while without SQLite, and then nobody takes the person for a guest", async () => {
    const secret = "k".repeat(44);
    const { accounts, signIn } = await newAccounts({ secret });
    const guest = newGuest();
    const cookies = await signIn(EMAIL);
    const { person } = await accounts.recognize(cookies, true);
    const missing = createArchive({ url: "file:/missing/test.db" });
    const nothing = () => Promise.resolve();
    const emailKey = Buffer.alloc(32);
    const options = { publicUrl: PUBLIC_URL, secret, emailKey, google: null, github: null, sendLink: null, handOver: nothing };
    const log = { info: () => undefined, error: () => undefined };
    const without = createPlayers(createAccounts({ ...options, database: missing.accounts, forgetTotals: nothing, log }), true);

    expect((await without.recognize(`${guest.cookie}; ${cookies}`, true)).person).toEqual(person);

    const later = `${guest.cookie}; ${withoutCache(cookies)}`;
    await expect(without.recognize(later, true)).rejects.toThrow();
    await expect(without.enter(later)).rejects.toThrow();
    // A guest needs nothing of SQLite.
    expect((await without.recognize(guest.cookie, true)).person?.id).toBe(guest.id);
  });

  it("only gets more time when the browser can receive its new cookie", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { accounts, signIn } = await newAccounts();
    const cookies = await signIn(EMAIL);
    vi.advanceTimersByTime(2 * DAY);
    const isRenewed = async (canRenew: boolean) =>
      (await accounts.recognize(cookies, canRenew)).setCookies.some((cookie) => /session_token=[^;]/.test(cookie));

    expect(await isRenewed(false)).toBe(false);
    expect(await isRenewed(true)).toBe(true);
  });

  it("isn't believed with another signature", async () => {
    const { accounts, signIn } = await newAccounts();
    const { signIn: signInElsewhere } = await newAccounts();
    await signIn(EMAIL);

    expect((await accounts.recognize(await signInElsewhere(EMAIL), true)).person).toBeNull();
  });
});

describe("a guest who signs in", () => {
  /** What an answer does with the cookie "asked", without its value. */
  const askedIn = ({ headers }: Response) =>
    headers
      .getSetCookie()
      .filter((setCookie) => /^[^=]*asked=/.test(setCookie))
      .map((setCookie) => setCookie.replace(/asked=[^;]+/, "asked=..."));

  it("is handed over to the account by the link that the same browser asked for, and nobody else is", async () => {
    const handOver = vi.fn(() => Promise.resolve());
    const { accounts, ask, signIn, open } = await newAccounts({ handOver });
    const guest = newGuest();
    // The account has it in small letters.
    const { link, cookies, response } = await ask("Ana@Example.com", guest.cookie);
    expect(askedIn(response)).toEqual(["__Secure-asked=...; Max-Age=600; Path=/api/auth; HttpOnly; Secure; SameSite=Lax"]);
    expect(cookies).toMatch(/^__Secure-asked=[\w-]{43}$/);
    expect(handOver).not.toHaveBeenCalled();

    const back = await open(link, together(guest.cookie, cookies));

    const { person } = await accounts.recognize(cookiesOf(back), true);
    expect(handOver.mock.calls).toEqual([[guest.id, person?.id]]);
    expect(askedIn(back)).toEqual(["__Secure-asked=; Max-Age=0; Path=/api/auth; HttpOnly; Secure; SameSite=Lax"]);
    await signIn(EMAIL);
    expect(handOver).toHaveBeenCalledOnce();
  });

  it("stays a guest with a link that another browser asked for", async () => {
    const handOver = vi.fn(() => Promise.resolve());
    const { accounts, logs, ask, open } = await newAccounts({ handOver });
    const { ask: askElsewhere } = await newAccounts();
    const own = await ask("ben@example.com");
    const elsewhere = await askElsewhere("eve@example.com");
    const signature = "a".repeat(43);

    const wrong = [signature, "eve@example.com", "%zz"].map((value) => `__Secure-asked=${value}`);
    const all = ["", own.cookies, elsewhere.cookies, ...wrong].map((cookies) => () => cookies);
    // The right value with the name that another page could write.
    const renamed = (right: string) => right.replace("__Secure-", "");
    for (const cookiesFrom of [...all, renamed]) {
      const { link, cookies: right } = await ask("eve@example.com");
      const back = await open(link, together(newGuest().cookie, cookiesFrom(right)));

      expect((await accounts.recognize(cookiesOf(back), true)).person?.account).not.toBeNull();
      // The cookie is still there for the link that this browser asked for.
      expect(askedIn(back)).toEqual([]);
    }
    expect(handOver).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });

  it("is also handed over with http on this computer, where no cookie needs https", async () => {
    const publicUrl = "http://localhost:3000";
    const handOver = vi.fn(() => Promise.resolve());
    const { accounts, ask, open } = await newAccounts({ publicUrl, handOver });
    const guest = newGuest(false);
    const { link, cookies, response } = await ask(EMAIL, guest.cookie, publicUrl);
    expect(askedIn(response)).toEqual(["asked=...; Max-Age=600; Path=/api/auth; HttpOnly; SameSite=Lax"]);

    const back = await open(link, together(guest.cookie, cookies));

    const { person } = await accounts.recognize(cookiesOf(back), true);
    expect(handOver.mock.calls).toEqual([[guest.id, person?.id]]);
    for (const setCookie of back.headers.getSetCookie()) expect(setCookie).not.toMatch(/^__|Secure|Domain/);
  });

  it("signs in although the hand-over fails", async () => {
    const err = new Error("no");
    const { accounts, logs, signIn } = await newAccounts({ handOver: () => Promise.reject(err) });

    const cookies = await signIn(EMAIL, newGuest().cookie);

    expect((await accounts.recognize(cookies, true)).person?.account).not.toBeNull();
    expect(logs).toEqual([{ err, message: "Somebody signed in without what they were doing as a guest" }]);
  });
});

/** Google and GitHub, as the server sees them. Any other address fails. */
function stubSites({ name = "Ana", email = EMAIL, verified = true, isPublic = false }: Partial<Profile> = {}) {
  const tokens = { access_token: "SECRET-TOKEN", refresh_token: "SECRET-TOKEN", token_type: "bearer", expires_in: 3_600 };
  const picture = "https://SECRET-PICTURE";
  const ofGoogle = { sub: "7", name, email, email_verified: verified, picture };
  const idToken = ["{}", JSON.stringify(ofGoogle), "{}"].map((part) => Buffer.from(part).toString("base64url")).join(".");
  const ofGitHub = { id: 7, login: "SECRET-LOGIN", name, email: isPublic ? email : null, avatar_url: picture };
  const replies: Record<string, object> = {
    "https://oauth2.googleapis.com/token": { ...tokens, scope: "openid email", id_token: idToken },
    "https://github.com/login/oauth/access_token": { ...tokens, scope: "user:email" },
    "https://api.github.com/user": ofGitHub,
    "https://api.github.com/user/emails": email === null ? [] : [{ email, primary: true, verified }],
  };
  vi.stubGlobal("fetch", (address: string | URL) => {
    const reply = replies[String(address)];
    return reply ? Promise.resolve(Response.json(reply)) : Promise.reject(new Error(`Nobody is at ${String(address)}`));
  });
}
interface Profile {
  readonly name: string | null;
  readonly email: string | null;
  readonly verified: boolean;
  /** Without this, GitHub only gives the email in a second request. */
  readonly isPublic: boolean;
}

describe.each([
  ["google", "https://accounts.google.com/o/oauth2/v2/auth"],
  ["github", "https://github.com/login/oauth/authorize"],
] as const)("%s", (provider, address) => {
  it("hands over the guest who made the trip, and does nothing in another browser", async () => {
    stubSites();
    const handOver = vi.fn(() => Promise.resolve());
    const { accounts, logs, open, leaveFor, signInWith, rowsOf } = await newAccounts({ [provider]: APP, handOver });
    const [eve, ben] = [newGuest(), newGuest()];
    const { wayBack } = await leaveFor(provider, eve.cookie);
    const { cookies: own } = await leaveFor(provider, ben.cookie);

    // Ben has also started a trip of his own the second time.
    for (const cookies of [ben.cookie, own]) {
      const back = await open(wayBack, cookies);
      expect(reasonOf(back)).toBe("state_mismatch");
      expect((await accounts.recognize(cookiesOf(back), true)).person).toBeNull();
    }
    expect(await rowsOf("sessions")).toEqual([]);
    expect(handOver).not.toHaveBeenCalled();
    expect(logs).toHaveLength(2);

    const { back } = await signInWith(provider, ben.cookie);
    const { person } = await accounts.recognize(cookiesOf(back), true);
    expect(handOver.mock.calls).toEqual([[ben.id, person?.id]]);
  });

  it.each([
    ["before", false],
    ["after", false],
    ["after", true],
  ])("is the same account as the link with that email, %s it (public email: %s)", async (when, isPublic) => {
    stubSites({ email: "Ana@Example.com", isPublic });
    const { accounts, logs, signIn, signInWith, rowsOf } = await newAccounts({ [provider]: APP });
    const ways = [() => signIn(EMAIL), async () => cookiesOf((await signInWith(provider)).back)];
    if (when === "before") ways.reverse();

    const ids: unknown[] = [];
    for (const way of ways) ids.push((await accounts.recognize(await way(), true)).person?.account?.id);

    expect(await rowsOf("accounts")).toMatchObject([{ id: ids[0] }]);
    expect(ids[1]).toBe(ids[0]);
    expect(await rowsOf("providers")).toMatchObject([{ provider, scope: null, access_token: null }]);
    expect(logs).toEqual([]);
  });

  it("saves nothing private but a code of the email and the first name, also the second time", async () => {
    stubSites({ name: "Ana SECRET-SURNAME" });
    const { leaveFor, signInWith, tables } = await newAccounts({ [provider]: APP });
    const { trip } = await leaveFor(provider);
    expect(trip.split("?")[0]).toBe(address);
    expect(new URL(trip).searchParams.get("redirect_uri")).toBe(`${PUBLIC_URL}/api/auth/callback/${provider}`);

    for (const time of ["the first time", "the second time"]) {
      const { back } = await signInWith(provider);

      expect(new URL(back.headers.get("location")!, PUBLIC_URL).href).toBe(`${PUBLIC_URL}/play`);
      const saved = await tables();
      expect(saved.accounts).toMatchObject([{ email: expect.stringMatching(EMAIL_CODE) as string, name: "Ana", image: null }]);
      expect(saved.providers).toEqual([
        {
          ...{ id: expect.any(String) as string, account_id: saved.accounts![0]!.id, provider, provider_account_id: "7" },
          ...{ scope: null, access_token: null, refresh_token: null, id_token: null, password: null },
          ...{ access_token_expires_at: null, refresh_token_expires_at: null },
          ...{ created_at: expect.any(Number) as number, updated_at: expect.any(Number) as number },
        },
      ]);
      for (const text of [JSON.stringify(saved), JSON.stringify([...back.headers])]) {
        expect(readable(text), time).not.toMatch(REAL_EMAIL);
        expect(readable(text), time).not.toContain("secret");
      }
    }
  });

  it.each([
    ["Ana", "Ana"],
    [" José  María López ", "José"],
    [" ", null],
    [null, null],
    ["ana@example.com", null],
  ])("gives the name %j, and the account has %j", async (name, expected) => {
    stubSites({ name });
    const { accounts, signInWith } = await newAccounts({ [provider]: APP });

    const { back } = await signInWith(provider);

    expect((await accounts.recognize(cookiesOf(back), true)).person?.account).toMatchObject({ name: expected });
  });

  it.each([
    ["that it hasn't verified", { verified: false }, "email_not_verified"],
    ["that it doesn't give", { email: null }, "email_not_found"],
  ])("can't sign in with an email %s", async (_what, profile, reason) => {
    stubSites(profile);
    const { logs, signInWith, rowsOf } = await newAccounts({ [provider]: APP });

    const { back } = await signInWith(provider);

    expect(reasonOf(back)).toBe(reason);
    expect(cookiesOf(back)).toBe("");
    expect(await rowsOf("accounts")).toEqual([]);
    expect(logs).toEqual([{ reason, message: "Somebody couldn't sign in" }]);
  });
});

it("deletes everything of an account", async () => {
  stubSites();
  const { accounts, archive, signIn, signInWith, post, rowsOf } = await newAccounts({ github: APP });
  await signInWith("github");
  const cookies = await signIn(EMAIL);
  const account = (await accounts.recognize(cookies, true)).person!.account!.id;
  const game = { type: "game", id: "1", endedAt: 1, rival: "ai", callMode: false, language: "en", reason: "surrender" } as const;
  await archive.keep({ ...game, winner: "person", turns: 1, accounts: [{ account, result: "win" }] });
  expect(await rowsOf("totals")).toHaveLength(1);

  expect((await post("delete-user", {}, cookies)).status).toBe(200);

  const left = await Promise.all(["accounts", "providers", "sessions", "verifications", "totals"].map(rowsOf));
  expect(left).toEqual([[], [], [], [], []]);
  expect((await accounts.recognize(withoutCache(cookies), true)).person).toBeNull();
});

it("keeps the account if its totals can't be deleted, so the person can try again", async () => {
  const { accounts, signIn, post } = await newAccounts({ forgetTotals: () => Promise.reject(new Error("no")) });
  const cookies = await signIn(EMAIL);

  await expect(post("delete-user", {}, cookies)).rejects.toThrow("no");

  expect((await accounts.recognize(withoutCache(cookies), true)).person?.account).not.toBeNull();
});

it("has the ways to sign in that are configured", async () => {
  expect((await newAccounts({ google: APP, github: APP })).accounts.ways).toEqual(["google", "github", "email"]);
  expect((await newAccounts({ github: APP, sendLink: null })).accounts.ways).toEqual(["github"]);
});
