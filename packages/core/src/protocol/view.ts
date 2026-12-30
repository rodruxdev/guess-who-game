import { z } from "zod";
import { CHARACTER_COUNT, type GameSummary, type GameView, type Rejection } from "../game";
import { QUESTION_CODES } from "../shared";

/**
 * What the rules tell each person, as schemas. The types of the rules explain each field. A test
 * compares both, so the build fails when the rules get a new field that is missing here.
 */

export const countSchema = z.number().int().nonnegative();
export const sideSchema = z.enum(["player", "rival"]);
/** Of a ready-made question. */
export const questionCodeSchema = z.enum(QUESTION_CODES);

export const endReasonSchema = z.enum([
  "correct_guess",
  "surrender",
  "claimed",
  "unknown_answers",
  "no_discards",
  "message_limit",
  "abandoned",
  "reported",
]);

const questionSchema = z.strictObject({
  type: z.literal("question"),
  id: countSchema,
  turnNumber: countSchema,
  side: sideSchema,
  text: z.string(),
  answers: z.array(z.string()).readonly(),
  requests: z.array(z.string()).readonly(),
  outcome: z.enum(["open", "accepted", "unknown", "unanswered", "unclear"]),
  clarification: z.string().optional(),
});

const readySchema = z.strictObject({
  type: z.literal("ready"),
  id: countSchema,
  turnNumber: countSchema,
  side: sideSchema,
  question: questionCodeSchema,
  answer: z.enum(["yes", "no", "dontKnow"]).nullable(),
});

const guessSchema = z.strictObject({
  type: z.literal("guess"),
  id: countSchema,
  turnNumber: countSchema,
  side: sideSchema,
  character: z.string(),
  correct: z.boolean(),
});

const resultSchema = z
  .strictObject({ winner: sideSchema.nullable(), reason: endReasonSchema, reportedBy: sideSchema.optional() })
  .refine(
    ({ reason, reportedBy }) => (reason === "reported") === (reportedBy !== undefined),
    "Only a report says who did it",
  );

export const viewSchema = z
  .strictObject({
    side: sideSchema,
    mode: z.enum(["human", "ai"]),
    callMode: z.boolean(),
    phase: z.enum(["choosing", "asking", "answering", "reviewing", "lowering", "calling", "ended"]),
    firstTurn: sideSchema,
    turn: sideSchema,
    turnNumber: countSchema,
    toAct: sideSchema.nullable(),
    canGuess: z.boolean(),
    requestsLeft: countSchema,
    clarificationsLeft: countSchema,
    own: z.strictObject({
      secret: z.string().nullable(),
      cards: z
        .array(z.strictObject({ character: z.string(), down: z.boolean() }))
        .length(CHARACTER_COUNT)
        .readonly(),
      upCount: countSchema,
      unknownCount: countSchema,
      missedTurns: countSchema,
      canSurrender: z.boolean(),
    }),
    other: z.strictObject({
      hasChosen: z.boolean(),
      secret: z.string().nullable(),
      down: z.array(z.boolean()).length(CHARACTER_COUNT).readonly(),
      upCount: countSchema,
      unknownCount: countSchema,
      missedTurns: countSchema,
      connected: z.boolean(),
    }),
    history: z.array(z.discriminatedUnion("type", [questionSchema, readySchema, guessSchema])).readonly(),
    messageCount: countSchema,
    messageLimit: countSchema.nullable(),
    invalidCount: countSchema,
    deadline: z.number().nullable(),
    claimWinAt: z.number().nullable(),
    result: resultSchema.nullable(),
  })
  .refine(({ side }) => side === "player", "The person who receives the view is always the player")
  .refine(
    ({ phase, other }) => phase === "ended" || other.secret === null,
    "The rival's character is hidden until the end",
  )
  .refine(
    ({ phase, result }) => (phase === "ended") === (result !== null),
    "A game has a result when it has ended, and only then",
  ) satisfies z.ZodType<GameView>;

export const summarySchema = z.strictObject({
  result: resultSchema,
  secrets: z.strictObject({ player: z.string().nullable(), rival: z.string().nullable() }),
  history: z
    .array(
      z.discriminatedUnion("type", [
        questionSchema.extend({ markedAsNotMatching: z.boolean() }),
        readySchema,
        guessSchema,
      ]),
    )
    .readonly(),
}) satisfies z.ZodType<GameSummary>;

export const rejectionSchema = z
  .strictObject({
    code: z.enum([
      "unknown_action",
      "malformed_action",
      "message_too_long",
      "game_ended",
      "wrong_phase",
      "not_your_turn",
      "already_chosen",
      "not_ready",
      "unknown_character",
      "invalid_position",
      "card_unchanged",
      "empty_message",
      "names_secret",
      "guess_needs_confirmation",
      "surrender_not_offered",
      "ai_games_only",
      "human_games_only",
      "connection_unchanged",
      "claim_not_available",
      "clarify_not_available",
      "not_due",
    ]),
    characters: z.array(z.string()).readonly().optional(),
  })
  .refine(
    ({ code, characters }) => (code === "guess_needs_confirmation") === (characters !== undefined),
    "Only a guess to confirm names characters",
  ) satisfies z.ZodType<Rejection>;
