import { describe, expect, expectTypeOf, it } from "vitest";
import { MAX_MESSAGE_LENGTH, type Rejection } from "../game";
import {
  ERROR_CODES,
  type GameMessage,
  type Reply,
  replySchema,
  type RoomMessage,
  type ToBrowser,
  type ToServer,
  toServerSchemas,
} from "./index";
import { type Plain, withUnknownField } from "./testing";

type Name = keyof typeof toServerSchemas;

const ask = { type: "ask", text: "a".repeat(MAX_MESSAGE_LENGTH) };

const VALID: Record<Name, object[]> = {
  watch: [{ gameId: "game-1" }, { roomCode: "AB2XYZ" }],
  act: [
    { action: ask },
    { action: ask, sendAnyway: true },
    { action: { type: "accept" } },
    { action: { type: "askReady", question: "roles:royal+roles:ruler" } },
    { action: { type: "answerReady", answer: "no" } },
  ],
  start: [{}],
  leave: [{}],
  report: [{}, { reason: "offensive" }, { reason: "unfair" }, { messageId: "m3", reason: "wrong_answer" }],
  rematch: [{}],
  rivalChoice: [{ choice: "simple" }, { choice: "tryAgain" }],
};

const INVALID: Record<Name, unknown[]> = {
  watch: [{}, { gameId: "game-1", roomCode: "AB2XYZ" }, { gameId: "" }, { roomCode: "AB2" }],
  act: [
    {},
    ask,
    { action: { ...ask, text: `${ask.text}a` } },
    { action: { type: "tick" } },
    { action: { type: "askReady", question: "hairColor:purple" } },
    { action: { type: "askReady", question: "Is your character bald?" } },
    { action: { type: "answerReady", answer: "Yes, of course" } },
    { action: { type: "answerReady", answer: "dontKnow" } },
    { action: ask, sendAnyway: false },
  ],
  start: [],
  leave: [],
  report: [{ reason: "They wrote my address" }, { messageId: 3 }],
  rematch: [],
  rivalChoice: [{}, { choice: "wait" }],
};

describe.each(Object.keys(VALID) as Name[])("the message %s", (name) => {
  const schema = toServerSchemas[name];

  it("fits when it is right", () => {
    for (const data of VALID[name]) expect(schema.parse(data)).toEqual(data);
  });

  it("doesn't fit with wrong, missing or unknown data", () => {
    const wrong = [undefined, null, "text", [], ...INVALID[name], ...VALID[name].flatMap(withUnknownField)];
    for (const data of wrong) expect(schema.safeParse(data).success).toBe(false);
  });
});

it("a room can be watched with its code as a person types it", () => {
  expect(toServerSchemas.watch.parse({ roomCode: " ab2xyz " })).toEqual({ roomCode: "AB2XYZ" });
});

describe("the reply to a message", () => {
  const confirm = { code: "guess_needs_confirmation", characters: ["id-00"] };

  it("is ok, or has the code of an error", () => {
    const others = ERROR_CODES.filter((code) => code !== "rejected");
    for (const reply of [
      { ok: true },
      ...others.map((code) => ({ ok: false, error: { code } })),
      { ok: false, error: { code: "rejected", rejection: { code: "not_your_turn" } } },
      { ok: false, error: { code: "rejected", rejection: confirm } },
    ]) {
      expect(replySchema.parse(reply)).toEqual(reply);
    }
  });

  it.each([
    ["an error that is ok", { ok: true, error: { code: "not_admin" } }],
    ["a failure without an error", { ok: false }],
    ["an unknown code", { ok: false, error: { code: "teapot" } }],
    ["a rejection without its reason", { ok: false, error: { code: "rejected" } }],
    ["a rejection in another error", { ok: false, error: { code: "not_admin", rejection: confirm } }],
    ["an unknown rejection", { ok: false, error: { code: "rejected", rejection: { code: "teapot" } } }],
    [
      "characters in a rejection that doesn't name them",
      { ok: false, error: { code: "rejected", rejection: { ...confirm, code: "names_secret" } } },
    ],
    [
      "a guess to confirm without its characters",
      { ok: false, error: { code: "rejected", rejection: { code: confirm.code } } },
    ],
  ])("can't be %s", (_, reply) => {
    expect(replySchema.safeParse(reply).success).toBe(false);
  });

  it("has nothing unknown in any of its parts", () => {
    for (const reply of [{ ok: true }, { ok: false, error: { code: "rejected", rejection: confirm } }]) {
      for (const changed of withUnknownField(reply)) {
        expect(replySchema.safeParse(changed).success).toBe(false);
      }
    }
  });
});

it("the types are the ones of the rules, in the shape that Socket.IO expects", () => {
  type Refused = Extract<Extract<Reply, { ok: false }>["error"], { code: "rejected" }>;
  expectTypeOf<Plain<Refused["rejection"]>>().toEqualTypeOf<Plain<Rejection>>();
  expectTypeOf<keyof ToServer>().toEqualTypeOf<Name>();
  expectTypeOf<ToServer["rivalChoice"]>().toEqualTypeOf<
    (data: { choice: "simple" | "tryAgain" }, reply: (reply: Reply) => void) => void
  >();
  expectTypeOf<ToBrowser>().toEqualTypeOf<{
    game: (message: GameMessage) => void;
    room: (message: RoomMessage) => void;
    closed: (message: { reason: "opened_elsewhere" | "room_closed" | "lost" }) => void;
  }>();
});
