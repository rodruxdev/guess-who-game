import type { Language } from "@whox-that/core/shared";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { FinishedGame } from "../records";

/*
 * Better Auth decides the fields of the first four tables, and fails without one of them. The ones that say
 * "empty" are never filled. The tables have no foreign keys, because not every SQLite checks them: the code
 * deletes all that belongs to an account.
 */

const time = (name: string) => integer(name, { mode: "timestamp_ms" });

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    /** The first word of the one in Google or GitHub, so it may not be good to show. Empty for who came with a link by email. */
    name: text("name").notNull(),
    /** Never the email, only a code made from it. */
    email: text("email").notNull(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull(),
    /** Empty. */
    image: text("image"),
    language: text("language").$type<Language>().notNull(),
    createdAt: time("created_at").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  ({ email }) => [uniqueIndex("accounts_email").on(email)],
);

/** Each browser where somebody is signed in. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    userId: text("account_id").notNull(),
    expiresAt: time("expires_at").notNull(),
    /** Empty, and the next one too. */
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: time("created_at").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  ({ token, userId, expiresAt }) => [
    uniqueIndex("sessions_token").on(token),
    index("sessions_account").on(userId),
    index("sessions_expires_at").on(expiresAt),
  ],
);

/** The Google and the GitHub of each account. */
export const providers = sqliteTable(
  "providers",
  {
    id: text("id").primaryKey(),
    userId: text("account_id").notNull(),
    /** "google" or "github". */
    providerId: text("provider").notNull(),
    /** Who the person is there. */
    accountId: text("provider_account_id").notNull(),
    /** From here to the password, empty. */
    scope: text("scope"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    password: text("password"),
    createdAt: time("created_at").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  ({ userId, providerId, accountId }) => [
    index("providers_account").on(userId),
    uniqueIndex("providers_provider_account").on(providerId, accountId),
  ],
);

/** The links by email that wait, and the people who are now at Google or GitHub. */
export const verifications = sqliteTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    /** For a link, a hash of its token. */
    identifier: text("identifier").notNull(),
    /** For a link, a JSON with the code of the email. */
    value: text("value").notNull(),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  ({ identifier, expiresAt }) => [
    index("verifications_identifier").on(identifier),
    index("verifications_expires_at").on(expiresAt),
  ],
);

/** Of the finished games of each account, against each kind of rival. */
export const totals = sqliteTable(
  "totals",
  {
    accountId: text("account_id").notNull(),
    rival: text("rival").$type<FinishedGame["rival"]>().notNull(),
    wins: integer("wins").notNull(),
    losses: integer("losses").notNull(),
    draws: integer("draws").notNull(),
  },
  ({ accountId, rival }) => [primaryKey({ columns: [accountId, rival] })],
);
