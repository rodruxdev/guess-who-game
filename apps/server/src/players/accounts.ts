import { createHmac, timingSafeEqual } from "node:crypto";
import type { SIGN_IN_WAYS } from "@whox-that/core/protocol";
import { type Language, LANGUAGES } from "@whox-that/core/shared";
import type { DBAdapterInstance, GenericEndpointContext } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import { magicLink } from "better-auth/plugins/magic-link";
import { personOfAccount } from "../records";
import type { SendLink } from "./email";
import { createEmailCode } from "./emailCode";
import { guestIn } from "./guests";
import type { Visitor } from "./players";

const SESSION_SECONDS = 30 * 24 * 60 * 60;
/** For so long, a cookie says who somebody is without asking SQLite. */
const CACHE_SECONDS = 5 * 60;
const LINK_SECONDS = 10 * 60;
/** The cookie of a browser that has asked for a link. */
const ASKED = "asked";

/** Of the app that we have made in Google or GitHub. */
interface App {
  readonly clientId: string;
  readonly clientSecret: string;
}

export interface AccountsOptions {
  /** The adapter of Better Auth for our tables. */
  readonly database: DBAdapterInstance;
  /** The address that people see. No other page can use this. */
  readonly publicUrl: string;
  /** Signs the cookies. */
  readonly secret: string;
  /** Makes the codes that we save in the place of the emails. With another key, a link starts a new account. */
  readonly emailKey: Buffer;
  /** Each way to sign in is null if this server doesn't have it. */
  readonly google: App | null;
  readonly github: App | null;
  readonly sendLink: SendLink | null;
  /** Gives what a guest is doing to the account where they have signed in. */
  readonly handOver: (guestId: string, personId: string) => Promise<void>;
  readonly forgetTotals: (accountId: string) => Promise<void>;
  readonly log: { info(details: object, message: string): void; error(details: object, message: string): void };
}

/** One of the requests of `/api/auth/`. */
export interface AccountsRequest {
  readonly method: string;
  /** The path with its query. */
  readonly url: string;
  /** Only these, so nothing else of the person is ever saved. */
  readonly headers: Readonly<Partial<Record<"cookie" | "origin" | "accept-language", string>>>;
  readonly body: object;
}

/** The first of our languages that the browser asks for, such as "pt" in "pt-BR,pt;q=0.9". */
function languageIn(header: string | null | undefined): Language {
  const wanted = (header ?? "").split(",").map((part) => part.trim().slice(0, 2).toLowerCase());
  return wanted.flatMap((start) => LANGUAGES.filter((language) => language === start))[0] ?? "en";
}

/** The first word of a name. Somebody could have written their email there. */
function firstNameIn(name: string | null | undefined): string {
  const [first = ""] = (name ?? "").trim().split(/\s+/, 1);
  return first.includes("@") ? "" : first;
}

/** The error that says what happened, such as the one of SQLite. Better Auth and Drizzle put it inside their own. */
function causeOf(error: unknown): unknown {
  if (!(error instanceof Error) || "code" in error || !(error.cause instanceof Error)) return error;
  return causeOf(error.cause);
}

const withCause = <Result>(work: Promise<Result>): Promise<Result> =>
  work.catch((error: unknown) => {
    throw causeOf(error);
  });

/** The accounts and their sessions, with Better Auth. No other file knows it. */
export function createAccounts(options: AccountsOptions) {
  const { database, publicUrl, secret, emailKey, google, github, sendLink, handOver, forgetTotals, log } = options;
  const codeOf = createEmailCode(emailKey);
  const askedOptions = { path: "/api/auth", httpOnly: true, secure: publicUrl.startsWith("https:"), sameSite: "lax" } as const;

  /** The value of `ASKED` for the code of an email. Better Auth signs its cookies with the same secret, but never this text. */
  const signatureOf = (code: string) => createHmac("sha256", secret).update(`${ASKED}:${code}`).digest("base64url");

  /** What Better Auth takes from a profile of Google or GitHub. Without an email, the person can't sign in. */
  const mapProfileToUser = ({ email, name }: { email?: string | null; name?: string | null }) => ({
    email: email && codeOf(email),
    name: firstNameIn(name),
  });

  /** Better Auth takes the code for the email, and saves it. The real one goes in `to`, only for `sendMagicLink`. */
  const withCode = ({ email }: { email: string }) => ({ email: codeOf(email), metadata: { to: email } });

  /**
   * Whether the browser that has just signed in is the one that wanted to. If not, somebody else could have sent
   * it a link to their own account.
   */
  async function hasAsked(userId: string, context: GenericEndpointContext): Promise<boolean> {
    // Google and GitHub. Better Auth has already checked it, with a cookie of its own.
    if (context.path === "/callback/:id") return true;
    const asked = context.getCookie(ASKED);
    const user = asked && (await context.context.internalAdapter.findUserById(userId));
    if (!user) return false;
    const [given, right] = [Buffer.from(asked), Buffer.from(signatureOf(user.email))];
    if (given.length !== right.length || !timingSafeEqual(given, right)) return false;
    context.setCookie(ASKED, "", { ...askedOptions, maxAge: 0 });
    return true;
  }

  const auth = betterAuth({
    database,
    baseURL: publicUrl,
    basePath: "/api/auth",
    secret,
    trustedOrigins: [publicUrl],
    socialProviders: {
      ...(google && { google: { ...google, mapProfileToUser } }),
      ...(github && { github: { ...github, mapProfileToUser } }),
    },
    hooks: {
      // The rest of the body stays.
      before: createAuthMiddleware(({ path, body }) =>
        Promise.resolve(path === "/sign-in/magic-link" ? { context: { body: withCode(body as { email: string }) } } : undefined),
      ),
    },
    plugins: sendLink
      ? [
          magicLink({
            expiresIn: LINK_SECONDS,
            storeToken: "hashed",
            async sendMagicLink({ email: code, url, metadata }, context) {
              await sendLink(String(metadata?.to), url, languageIn(String(metadata?.language)));
              context?.setCookie(ASKED, signatureOf(code), { ...askedOptions, maxAge: LINK_SECONDS });
            },
          }),
        ]
      : [],
    session: {
      expiresIn: SESSION_SECONDS,
      cookieCache: { enabled: true, maxAge: CACHE_SECONDS },
      // A person can delete their account whenever they signed in.
      freshAge: 0,
    },
    // Their tokens are only needed to know who the person is, so they are never saved, and the permissions neither.
    account: { updateAccountOnSignIn: false },
    user: {
      additionalFields: { language: { type: "string", required: false, input: false, defaultValue: "en" } },
      // Before, so if something fails, the person is still there to try again.
      deleteUser: { enabled: true, beforeDelete: ({ id }) => forgetTotals(id) },
      // Or somebody could take the account of an email that isn't theirs.
      validateUserInfo: ({ user, source }) =>
        source.method === "oauth" && source.action !== "sign-in" && user.emailVerified !== true
          ? { error: "email_not_verified" }
          : undefined,
    },
    databaseHooks: {
      user: {
        create: {
          before: (_user, context) =>
            Promise.resolve({ data: { image: null, language: languageIn(context?.headers?.get("accept-language")) } }),
        },
      },
      account: {
        create: {
          before: () =>
            Promise.resolve({
              data: {
                scope: null,
                accessToken: null,
                refreshToken: null,
                idToken: null,
                accessTokenExpiresAt: null,
                refreshTokenExpiresAt: null,
              },
            }),
        },
      },
      session: {
        create: {
          // The request that creates the session also has the cookie of the guest, and only that guest is handed over.
          async after({ userId }, context) {
            if (!context) return;
            try {
              const isTheirs = await hasAsked(userId, context);
              const guest = guestIn(context.headers?.get("cookie") ?? undefined);
              if (isTheirs && guest) await handOver(guest.id, personOfAccount(userId));
            } catch (error) {
              log.error({ err: causeOf(error) }, "Somebody signed in without what they were doing as a guest");
            }
          },
        },
      },
    },
    advanced: {
      // It would save the address of each session.
      ipAddress: { disableIpTracking: true },
      // By default, it checks nothing in a test.
      disableOriginCheck: false,
    },
    // `http/limits.ts` does it without saving addresses.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    // Its lines can have emails and addresses. Its errors come here instead, and go to our log.
    logger: { disabled: true },
    onAPIError: { throw: true, errorURL: `${publicUrl}/` },
  });

  return {
    /** The ways to sign in that this server has. */
    ways: [google && "google", github && "github", sendLink && "email"].filter(
      (way): way is (typeof SIGN_IN_WAYS)[number] => way !== null,
    ),

    /**
     * The person of a session, or null without one. Fails if SQLite can't tell. The session only gets more time
     * with `canRenew`, because the browser has to receive its new cookie.
     */
    async recognize(cookies: string | undefined, canRenew: boolean): Promise<Visitor> {
      const { headers, response } = await withCause(
        auth.api.getSession({
          headers: new Headers({ cookie: cookies ?? "" }),
          query: { disableRefresh: !canRenew },
          returnHeaders: true,
        }),
      );
      const setCookies = headers.getSetCookie();
      if (!response) return { person: null, setCookies };
      const { id, name } = response.user;
      const account = { id, name: name || null };
      return { person: { id: personOfAccount(id), account }, setCookies };
    },

    /** Answers with a JSON, or by sending the browser to another address, always with the cookies. */
    async handle({ method, url, headers, body }: AccountsRequest): Promise<Response> {
      const request = new Request(new URL(url, publicUrl), {
        method,
        headers: method === "POST" ? { ...headers, "content-type": "application/json" } : headers,
        ...(method === "POST" && { body: JSON.stringify(body) }),
      });
      const response = await withCause(auth.handler(request));
      if (response.status >= 500) throw new Error("Better Auth failed");
      const location = response.headers.get("location");
      const reason = location && new URL(location, publicUrl).searchParams.get("error");
      // Such as "INVALID_TOKEN" or "access_denied". Anybody can write another text in the address.
      if (reason) log.info({ reason: /^\w{1,50}$/.test(reason) ? reason : "unknown" }, "Somebody couldn't sign in");
      return response;
    },
  };
}

export type Accounts = ReturnType<typeof createAccounts>;
