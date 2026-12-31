import { z } from "zod";
import { idSchema, nicknameSchema, roomCodeSchema, roomSettingsSchema, sentAtSchema } from "./fields";
import { countSchema, sideSchema } from "./view";

const personSchema = z.strictObject({
  name: nicknameSchema,
  connected: z.boolean(),
  /** Their character, never which one. */
  hasChosen: z.boolean(),
  wantsRematch: z.boolean(),
});

/** A friend room. The server sends it again after each change. */
export const roomMessageSchema = z.strictObject({
  code: roomCodeSchema,
  /** Grows with each change of the room or of its game, which has the same one. */
  version: countSchema,
  sentAt: sentAtSchema,
  settings: roomSettingsSchema,
  state: z.enum(["waiting", "choosing", "playing", "ended"]),
  /** Null while the room waits for a friend. */
  gameId: idSchema.nullable(),
  player: personSchema,
  /** Null when there is nobody else. */
  rival: personSchema.nullable(),
  admin: sideSchema,
  /** When the friend becomes the admin. Null unless the admin is away. */
  adminChangeAt: z.number().nullable(),
  /** When the room closes if nothing else happens: 30 minutes after a game ends without a rematch. */
  closesAt: z.number().nullable(),
});

export type RoomMessage = z.infer<typeof roomMessageSchema>;
