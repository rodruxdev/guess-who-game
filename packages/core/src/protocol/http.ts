import { z } from "zod";
import {
  idSchema,
  languageSchema,
  nameSchema,
  nicknameSchema,
  placeSchema,
  roomSettingsSchema,
} from "./fields";
import { countSchema } from "./view";

/** The reply of `GET /api/me`. */
export const meSchema = z.strictObject({
  type: z.enum(["guest", "account"]),
  name: nameSchema,
  /** For today. */
  aiGamesLeft: countSchema,
  /** The unfinished game or the open room to go back to. */
  returnTo: placeSchema.nullable(),
});

/** The body of `POST /api/games`. It replies with a `gamePlaceSchema`. */
export const newGameSchema = z.strictObject({
  opponent: z.enum(["ai", "simple"]),
  language: languageSchema,
  /** For a rematch, so that the first turn alternates. */
  previousGameId: idSchema.optional(),
});

/** The body of `POST /api/rooms`. It replies with a `roomPlaceSchema`. */
export const newRoomSchema = roomSettingsSchema.safeExtend({ nickname: nicknameSchema });

/** The body of `POST /api/rooms/:code/join`. It replies with a `roomPlaceSchema`. */
export const joinRoomSchema = z.strictObject({ nickname: nicknameSchema });
