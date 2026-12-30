import { describe, expect, it } from "vitest";
import {
  ERROR_CODES,
  errorBodySchema,
  gamePlaceSchema,
  HTTP_STATUS,
  joinRoomSchema,
  meSchema,
  newGameSchema,
  newRoomSchema,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  roomCodeSchema,
  roomPlaceSchema,
  signInByEmailSchema,
  signInReplySchema,
  signInSchema,
} from "./index";
import { withUnknownField } from "./testing";

const ID = "V1StGXR8_Z5jdHi6B-myT";
const room = { language: "pt", timerMinutes: 2, callMode: false, nickname: "Ana" };
const me = { type: "guest", name: null, aiGamesLeft: 1, returnTo: null, signIn: ["google"], totals: null };
const NONE = { wins: 0, losses: 0, draws: 0 };
const totals = { simple: NONE, ai: { wins: 3, losses: 2, draws: 1 }, friend: NONE };
const link = { email: "ana@example.com", callbackURL: "/play", metadata: { language: "pt" } };

describe("a room code", () => {
  it("has characters that nobody mistakes for others", () => {
    expect(ROOM_CODE_ALPHABET).toMatch(/^[A-Z2-9]+$/);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[01ILO]/);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(31);
    expect(ROOM_CODE_LENGTH).toBe(6);
  });

  it("can be typed in lower case and with spaces around it", () => {
    expect(roomCodeSchema.parse(" ab2xyz\n")).toBe("AB2XYZ");
    expect(roomCodeSchema.parse("AB2XYZ")).toBe("AB2XYZ");
  });

  it.each(["", "AB2XY", "AB2XYZZ", "AB2 XYZ", "AB2XY0", "AB2XY1", "AB2XYI", "AB2XYL", "AB2XYO", "AB2XY-", "AB2XYÑ"])(
    "can't be %j",
    (code) => {
      expect(roomCodeSchema.safeParse(code).success).toBe(false);
    },
  );
});

describe("a nickname", () => {
  const nickname = (typed?: string) => joinRoomSchema.safeParse({ nickname: typed }).data?.nickname;
  const twenty = "a".repeat(20);

  it.each([
    ["one character", "Z", "Z"],
    ["20 characters", twenty, twenty],
    ["spaces around it", "  Ana María ", "Ana María"],
    ["20 letters whose accents come apart", "e\u0301".repeat(20), "é".repeat(20)],
    ["an emoji", "Ana 🔥", "Ana 🔥"],
  ])("can have %s", (_, typed, kept) => {
    expect(nickname(typed)).toBe(kept);
  });

  it.each([
    ["no text", undefined],
    ["an empty text", ""],
    ["only spaces", "   "],
  ])("is null with %s", (_, typed) => {
    expect(nickname(typed)).toBeNull();
  });

  it.each([
    ["21 characters", `${twenty}a`],
    ["two lines", "Ana\nMaría"],
    ["a line separator", "Ana\u2028María"],
    ["a control character", "Ana\u0007María"],
    ["a space without width", "Ana\u200bMaría"],
    ["a mark that turns the text around", "Ana\u202eMaría"],
  ])("can't have %s", (_, typed) => {
    expect(nickname(typed)).toBeUndefined();
  });
});

describe("what the browser asks for", () => {
  it("starts a game, also after another one", () => {
    const game = { opponent: "ai", language: "es" };
    for (const body of [game, { ...game, opponent: "simple", previousGameId: ID }]) {
      expect(newGameSchema.parse(body)).toEqual(body);
    }
    for (const change of [
      { opponent: "human" },
      { language: "fr" },
      { previousGameId: "" },
      { previousGameId: "a".repeat(65) },
      { previousGameId: null },
    ]) {
      expect(newGameSchema.safeParse({ ...game, ...change }).success).toBe(false);
    }
  });

  it("signs in by email or with another site, and goes back to the start by default", () => {
    expect(signInByEmailSchema.parse(link)).toEqual(link);
    expect(signInByEmailSchema.parse({ ...link, callbackURL: undefined }).callbackURL).toBe("/");
    expect(signInSchema.parse({ provider: "github" })).toEqual({ provider: "github", callbackURL: "/" });
    for (const change of [{ email: "ana" }, { email: `${"a".repeat(250)}@example.com` }, { metadata: { language: "fr" } }]) {
      expect(signInByEmailSchema.safeParse({ ...link, ...change }).success).toBe(false);
    }
    expect(signInSchema.safeParse({ provider: "facebook" }).success).toBe(false);
  });

  it("creates a room with one of the timers or none", () => {
    for (const timerMinutes of [1, 2, 5, null]) {
      expect(newRoomSchema.parse({ ...room, timerMinutes })).toEqual({ ...room, timerMinutes });
    }
    for (const timerMinutes of [0, 3, "2", undefined]) {
      expect(newRoomSchema.safeParse({ ...room, timerMinutes }).success).toBe(false);
    }
  });

  it("creates a room in call mode only without a timer", () => {
    const call = { ...room, callMode: true };
    expect(newRoomSchema.safeParse(call).success).toBe(false);
    expect(newRoomSchema.parse({ ...call, timerMinutes: null })).toMatchObject({ callMode: true });
  });
});

describe("what the server replies", () => {
  it("says who you are, the AI games left and where you can return to", () => {
    for (const reply of [
      me,
      { type: "account", name: "Ana", aiGamesLeft: 0, returnTo: { gameId: ID }, signIn: [], totals },
      { ...me, returnTo: { roomCode: "AB2XYZ" } },
    ]) {
      expect(meSchema.parse(reply)).toEqual(reply);
    }
    for (const change of [
      { type: "robot" },
      { name: "" },
      { aiGamesLeft: null },
      { aiGamesLeft: -1 },
      { returnTo: { gameId: ID, roomCode: "AB2XYZ" } },
      { signIn: ["password"] },
      { totals: { ...totals, ai: { wins: -1, losses: 0, draws: 0 } } },
      { totals: { simple: NONE } },
    ]) {
      expect(meSchema.safeParse({ ...me, ...change }).success).toBe(false);
    }
  });

  it("only has the errors that have an HTTP status", () => {
    expect(HTTP_STATUS).toMatchObject({ invalid_request: 400, room_not_found: 404, room_full: 409 });
    for (const code of [...ERROR_CODES, "teapot"]) {
      expect(errorBodySchema.safeParse({ error: { code } }).success).toBe(code in HTTP_STATUS);
    }
  });
});

it.each([
  ["a new game", newGameSchema, { opponent: "ai", language: "es" }],
  ["a new room", newRoomSchema, room],
  ["joining a room", joinRoomSchema, { nickname: "Ana" }],
  ["who you are", meSchema, { ...me, returnTo: { gameId: ID }, totals }],
  ["signing in by email", signInByEmailSchema, link],
  ["signing in with another site", signInSchema, { provider: "google", callbackURL: "/" }],
  ["the reply with the address of that site", signInReplySchema, { url: "https://github.com/login", redirect: true }],
  ["the reply with a game", gamePlaceSchema, { gameId: ID }],
  ["the reply with a room", roomPlaceSchema, { roomCode: "AB2XYZ" }],
  ["an error", errorBodySchema, { error: { code: "room_full" } }],
])("nothing unknown fits in %s", (_, schema, message) => {
  expect(schema.safeParse(message).success).toBe(true);
  for (const changed of withUnknownField(message)) {
    expect(schema.safeParse(changed).success).toBe(false);
  }
});
