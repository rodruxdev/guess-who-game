import { z } from "zod";
import {
  idSchema,
  languageSchema,
  nicknameSchema,
  placeSchema,
  roomSettingsSchema,
} from "./fields";
import { countSchema } from "./view";

/** The ways to sign in that a server can have. */
export const SIGN_IN_WAYS = ["google", "github", "email"] as const;

const totalSchema = z.strictObject({ wins: countSchema, losses: countSchema, draws: countSchema });

/** The reply of `GET /api/me`. */
export const meSchema = z.strictObject({
  type: z.enum(["guest", "account"]),
  /** Of the account, and only for its owner. Null for a guest, or without one. */
  name: z.string().min(1).nullable(),
  /** How many games against the AI can start now. Only to inform: the server decides again when one starts. */
  aiGamesLeft: countSchema,
  /** The unfinished game or the open room to go back to. */
  returnTo: placeSchema.nullable(),
  /** The ones that this server has. */
  signIn: z.array(z.enum(SIGN_IN_WAYS)),
  /** The finished games of the account, against each kind of rival. Null for a guest, or if they can't be read now. */
  totals: z.strictObject({ simple: totalSchema, ai: totalSchema, friend: totalSchema }).nullable(),
});

/**
 * A path of the game where the browser goes afterwards. If something fails, it also gets `?error=`. The server
 * checks that it isn't another site.
 */
const goBackSchema = z.string().max(200).default("/");

/** The body of `POST /api/auth/sign-in/social`. The browser has to go to the `url` of the reply. */
export const signInSchema = z.strictObject({
  provider: z.enum(["google", "github"]),
  callbackURL: goBackSchema,
});
export const signInReplySchema = z.strictObject({ url: z.url(), redirect: z.boolean() });

/** The body of `POST /api/auth/sign-in/magic-link`, which sends a link by email. */
export const signInByEmailSchema = z.strictObject({
  email: z.email().max(254),
  callbackURL: goBackSchema,
  /** The language of the email. */
  metadata: z.strictObject({ language: languageSchema }),
});

/** The reply of `POST /api/auth/sign-in/magic-link`. */
export const linkSentSchema = z.strictObject({ status: z.literal(true) });

/** The reply of `POST /api/auth/sign-out` and of `POST /api/auth/delete-user`, which has a message. */
export const signedOutSchema = z.strictObject({ success: z.literal(true), message: z.string().optional() });

/** The body of `POST /api/games`. It replies with a `gamePlaceSchema`. */
export const newGameSchema = z.strictObject({
  opponent: z.enum(["ai", "simple"]),
  language: languageSchema,
  /** For a rematch, so that the first turn alternates. */
  previousGameId: idSchema.optional(),
});

/** The body of `POST /api/rooms`. It replies with a `roomPlaceSchema`. */
export const newRoomSchema = roomSettingsSchema.safeExtend({ nickname: nicknameSchema.default(null) });

/** The body of `POST /api/rooms/:code/join`. It replies with a `roomPlaceSchema`. */
export const joinRoomSchema = z.strictObject({ nickname: nicknameSchema.default(null) });
