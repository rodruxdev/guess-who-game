/**
 * Everything that the browser and the server say to each other. In every message to the browser,
 * `player` is the person who receives it, and `rival` is the other side.
 */
export { ERROR_CODES, errorBodySchema, HTTP_STATUS } from "./errors";
export type { ErrorCode } from "./errors";
export {
  gamePlaceSchema,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  roomCodeSchema,
  roomPlaceSchema,
} from "./fields";
export type { ChatMessage, GameMessage } from "./gameMessage";
export {
  joinRoomSchema,
  linkSentSchema,
  meSchema,
  newGameSchema,
  newRoomSchema,
  SIGN_IN_WAYS,
  signedOutSchema,
  signInByEmailSchema,
  signInReplySchema,
  signInSchema,
} from "./http";
export type { RoomMessage } from "./roomMessage";
export { replySchema, REPORT_REASONS, toBrowserSchemas, toServerSchemas } from "./sockets";
export type { Reply, ToBrowser, ToServer } from "./sockets";
