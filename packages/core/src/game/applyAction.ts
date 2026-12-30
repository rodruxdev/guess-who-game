import type { z } from "zod";
import type { QuestionCode } from "../shared";
import { type Action, actionSchema, playerActionSchema } from "./actionSchema";
import { IDLE_AI_TURNS_DRAW, MAX_INVALID_MESSAGES, UNKNOWN_DRAW } from "./limits";
import { mentions } from "./names";
import {
  canGuess,
  canSurrender,
  claimWinAt,
  clarificationsLeft,
  isBeingPlayed,
  openQuestion,
  openReady,
  otherSide,
  requestsLeft,
  sideToAct,
} from "./rules";
import type {
  ActionContext,
  ActionResult,
  EndReason,
  GameEvent,
  GameState,
  Phase,
  QuestionEntry,
  QuestionOutcome,
  ReadyEntry,
  Rejection,
  RejectionCode,
  Side,
} from "./types";

type Mutable<T> = T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;

/** One action being applied to a private copy of the state. */
interface Move {
  readonly state: Mutable<GameState>;
  readonly side: Side;
  readonly now: number;
  readonly events: GameEvent[];
}

type Verdict = Rejection | null;

/** Taking one of these steps shows the player is there. */
const STEPS: readonly Action["type"][] = [
  "ask",
  "guess",
  "answer",
  "askReady",
  "answerReady",
  "dontKnow",
  "requestBetter",
  "askToClarify",
  "accept",
  "endTurn",
];

const isBlank = (text: string): boolean => text.trim() === "";

const reject = (code: RejectionCode): Rejection => ({ code });

/**
 * Applies what a person sent, whatever it is. The check runs here, next to the
 * rules, and not in the routes of the server, so no route can skip it. The server
 * uses `applyAction` for the AI and for what only the system may do.
 */
export function applyPlayerAction(
  state: GameState,
  side: Side,
  value: unknown,
  context: ActionContext,
): ActionResult {
  return apply(playerActionSchema, state, side, value, context);
}

/** Applies one action. A rejection returns the very same state. */
export function applyAction(
  state: GameState,
  side: Side,
  action: Action,
  context: ActionContext,
): ActionResult {
  return apply(actionSchema, state, side, action, context);
}

function apply(
  schema: z.ZodType<Action>,
  state: GameState,
  side: Side,
  value: unknown,
  { now }: ActionContext,
): ActionResult {
  const refuse = (rejection: Rejection): ActionResult => ({ ok: false, state, rejection });
  if (state.phase === "ended") return refuse(reject("game_ended"));
  const checked = schema.safeParse(value);
  if (!checked.success) return refuse(mismatch(checked.error));
  const action = checked.data;
  const move: Move = {
    state: structuredClone(state) as Mutable<GameState>,
    side,
    now,
    events: [],
  };
  const rejection = perform(move, action);
  if (rejection) return refuse(rejection);
  if (STEPS.includes(action.type)) move.state.sides[side].missedTurns = 0;
  const { phase, messageCount, messageLimit } = move.state;
  if (phase !== "ended" && messageLimit !== null && messageCount >= messageLimit) {
    end(move, null, "message_limit");
  }
  return { ok: true, state: move.state, events: move.events };
}

/** Tells which part of the action is wrong, never what it held. */
function mismatch({ issues: [issue] }: z.ZodError): Rejection {
  const part = issue?.path[0];
  if (part === "type") return reject("unknown_action");
  if (part === "position" || part === "down") return reject("invalid_position");
  return reject(issue?.code === "too_big" ? "message_too_long" : "malformed_action");
}

function perform(move: Move, action: Action): Verdict {
  switch (action.type) {
    case "choose":
      return choose(move, action.character);
    case "start":
      return start(move);
    case "ask":
      return ask(move, action.text);
    case "guess":
      return guess(move, action.character);
    case "answer":
      return answer(move, action.text);
    case "askReady":
      return askReady(move, action.question);
    case "answerReady":
      return answerReady(move, action.answer);
    case "requestBetter":
      return requestBetter(move, action.text ?? "");
    case "askToClarify":
      return askToClarify(move, action.text ?? "");
    case "accept":
      return accept(move);
    case "setCard":
      return setCard(move, action.position, action.down);
    case "endTurn":
      return endTurn(move);
    case "dontKnow":
      return dontKnow(move);
    case "surrender":
      return surrender(move);
    case "invalidMessage":
      return invalidMessage(move);
    case "disconnect":
      return setConnected(move, false);
    case "reconnect":
      return setConnected(move, true);
    case "claimWin":
      return claimWin(move);
    case "report":
      return report(move);
    case "abandon":
      return leaveAi(move, null, "abandoned");
    case "giveUp":
      return leaveAi(move, otherSide(move.side), "surrender");
    case "tick":
      return tick(move);
  }
}

function choose(move: Move, character: string): Verdict {
  const { state, side, events } = move;
  if (state.phase !== "choosing") return reject("wrong_phase");
  if (state.sides[side].secret !== null) return reject("already_chosen");
  if (!state.characters.includes(character)) return reject("unknown_character");
  state.sides[side].secret = character;
  events.push({ type: "chose", side });
  // Nobody has to start an AI game: the second choice does it, and the first one is too early.
  if (state.mode === "ai") start(move);
  return null;
}

function start(move: Move): Verdict {
  const { phase, sides, firstTurn, callMode } = move.state;
  if (phase !== "choosing") return reject("wrong_phase");
  if (sides.player.secret === null || sides.rival.secret === null) return reject("not_ready");
  if (callMode) enter(move, "calling");
  else startTurn(move, firstTurn);
  return null;
}

function ask(move: Move, text: string): Verdict {
  const { state, side, events } = move;
  const rejection = outOfTurn(move, "asking") ?? checkQuestion(state, text);
  if (rejection) return rejection;
  state.history.push({
    type: "question",
    id: state.history.length + 1,
    turnNumber: state.turnNumber,
    side,
    text,
    answers: [],
    requests: [],
    outcome: "open",
  });
  state.messageCount += 1;
  events.push({ type: "asked", side, text });
  enter(move, "answering");
  return null;
}

function answer(move: Move, text: string): Verdict {
  const { state, side, events } = move;
  const rejection = outOfTurn(move, "answering");
  if (rejection) return rejection;
  if (openReady(state)) return reject("wrong_phase");
  if (isBlank(text)) return reject("empty_message");
  // Only the answerer's own name is blocked: "she is Aang's friend" is a fair answer.
  if (mentions(text, namesOf(state, state.sides[side].secret))) return reject("names_secret");
  question(state).answers.push(text);
  state.messageCount += 1;
  events.push({ type: "answered", side, text });
  if (requestsLeft(state) > 0) enter(move, "reviewing");
  // "Then the game moves on": the answer to the last request needs no review.
  else acceptAnswer(move);
  return null;
}

/** It can't name a character, so it is never a guess. */
function askReady(move: Move, code: QuestionCode): Verdict {
  const { state, side, events } = move;
  if (state.mode !== "human") return reject("human_games_only");
  const rejection = outOfTurn(move, "asking");
  if (rejection) return rejection;
  state.history.push({
    type: "ready",
    id: state.history.length + 1,
    turnNumber: state.turnNumber,
    side,
    question: code,
    answer: null,
  });
  state.messageCount += 1;
  events.push({ type: "askedReady", side, question: code });
  enter(move, "answering");
  return null;
}

/** A yes or a no is always clear, so nobody reviews it. */
function answerReady(move: Move, answer: "yes" | "no"): Verdict {
  const { state, side, events } = move;
  const rejection = outOfTurn(move, "answering");
  if (rejection) return rejection;
  const ready: Mutable<ReadyEntry> | null = openReady(state);
  if (!ready) return reject("wrong_phase");
  ready.answer = answer;
  state.messageCount += 1;
  events.push({ type: "answeredReady", side, answer });
  enter(move, "lowering");
  return null;
}

function requestBetter(move: Move, text: string): Verdict {
  const { state, side, events } = move;
  const rejection = outOfTurn(move, "reviewing");
  if (rejection) return rejection;
  // The text is optional: a plain "please be clearer" button is enough.
  if (!isBlank(text)) {
    const named = checkQuestion(state, text);
    if (named) return named;
  }
  question(state).requests.push(text);
  state.messageCount += 1;
  events.push({ type: "betterRequested", side, text });
  enter(move, "answering");
  return null;
}

function askToClarify(move: Move, text: string): Verdict {
  const { state, side, events } = move;
  const rejection = outOfTurn(move, "answering");
  if (rejection) return rejection;
  if (clarificationsLeft(state) <= 0) return reject("clarify_not_available");
  if (mentions(text, namesOf(state, state.sides[side].secret))) return reject("names_secret");
  question(state).clarification = text;
  closeQuestion(state, "unclear");
  state.clarifyCount += 1;
  state.messageCount += 1;
  events.push({ type: "clarifyRequested", side, text });
  enter(move, "asking");
  return null;
}

function dontKnow(move: Move): Verdict {
  const { state, side, events } = move;
  const rejection = outOfTurn(move, "answering");
  if (rejection) return rejection;
  const own = state.sides[side];
  own.unknownCount += 1;
  state.messageCount += 1;
  const ready: Mutable<ReadyEntry> | null = openReady(state);
  if (ready) ready.answer = "dontKnow";
  else closeQuestion(state, "unknown");
  events.push({ type: "didNotKnow", side, count: own.unknownCount });
  if (own.unknownCount >= UNKNOWN_DRAW) end(move, null, "unknown_answers");
  else enter(move, "asking");
  return null;
}

function surrender(move: Move): Verdict {
  if (!canSurrender(move.state, move.side)) return reject("surrender_not_offered");
  end(move, otherSide(move.side), "surrender");
  return null;
}

function invalidMessage(move: Move): Verdict {
  const { state, side, events } = move;
  if (state.mode !== "ai") return reject("ai_games_only");
  if (state.phase === "choosing" || state.phase === "lowering") return reject("wrong_phase");
  if (sideToAct(state) !== side) return reject("not_your_turn");
  state.messageCount += 1;
  events.push({ type: "invalidMessage", side });
  // Invalid answers only use up messages: passing the turn would reward the answerer.
  if (side !== state.turn) return null;
  state.invalidCount += 1;
  if (state.invalidCount >= MAX_INVALID_MESSAGES) {
    if (state.phase === "reviewing") closeQuestion(state, "accepted");
    passTurn(move);
  }
  return null;
}

function setConnected({ state, side, now, events }: Move, connected: boolean): Verdict {
  const own = state.sides[side];
  if ((own.disconnectedAt === null) === connected) return reject("connection_unchanged");
  own.disconnectedAt = connected ? null : now;
  events.push({ type: connected ? "reconnected" : "disconnected", side });
  return null;
}

function claimWin(move: Move): Verdict {
  const from = claimWinAt(move.state, move.side);
  if (from === null || move.now < from) return reject("claim_not_available");
  end(move, move.side, "claimed");
  return null;
}

function report(move: Move): Verdict {
  if (move.state.mode !== "human") return reject("human_games_only");
  if (!isBeingPlayed(move.state)) return reject("wrong_phase");
  end(move, null, "reported");
  return null;
}

/** Also before the start. */
function leaveAi(move: Move, winner: Side | null, reason: EndReason): Verdict {
  if (move.state.mode !== "ai") return reject("ai_games_only");
  end(move, winner, reason);
  return null;
}

/** A late action still counts if it arrives before the tick that reports the timeout. */
function tick(move: Move): Verdict {
  const { state, now, events } = move;
  const late = sideToAct(state);
  if (late === null || state.deadline === null || now < state.deadline) return reject("not_due");
  events.push({ type: "timedOut", side: late, phase: state.phase });
  // Only not asking or not answering is a missed turn. Not reviewing or not
  // lowering cards has a harmless default: accept the answer, end the turn.
  if (state.phase === "asking") {
    state.sides[late].missedTurns += 1;
    passTurn(move);
  } else if (state.phase === "answering") {
    state.sides[late].missedTurns += 1;
    if (openQuestion(state)?.answers.length) acceptAnswer(move);
    else {
      // The asker shouldn't lose the turn because the other side is away.
      if (!openReady(state)) closeQuestion(state, "unanswered");
      enter(move, "asking");
    }
  } else if (state.phase === "reviewing") acceptAnswer(move);
  else passTurn(move);
  return null;
}

function accept(move: Move): Verdict {
  const rejection = outOfTurn(move, "reviewing");
  if (!rejection) acceptAnswer(move);
  return rejection;
}

function guess(move: Move, character: string): Verdict {
  const { state, side, events } = move;
  if (!canGuess(state, side)) {
    const theirTurn = state.phase !== "choosing" && state.turn !== side;
    return reject(theirTurn ? "not_your_turn" : "wrong_phase");
  }
  if (!state.characters.includes(character)) return reject("unknown_character");
  closeAnswered(state);
  const correct = state.sides[otherSide(side)].secret === character;
  // A guess is a move, not a chat message, so it doesn't use up the message limit.
  state.history.push({
    type: "guess",
    id: state.history.length + 1,
    turnNumber: state.turnNumber,
    side,
    character,
    correct,
  });
  events.push({ type: "guessed", side, character, correct });
  if (correct) end(move, side, "correct_guess");
  else if (state.phase !== "calling") passTurn(move);
  return null;
}

function setCard({ state, side, events }: Move, position: number, down: boolean): Verdict {
  const cards = state.sides[side].down;
  if (cards[position] === undefined) return reject("invalid_position");
  if (cards[position] === down) return reject("card_unchanged");
  cards[position] = down;
  // Any lowered card counts as a discard, even one lowered between the AI's turns.
  if (down && side === state.aiSide) {
    state.aiIdleTurns = 0;
    state.aiLoweredThisTurn = state.turn === side;
  }
  events.push({ type: "cardMoved", side, position, down });
  return null;
}

/** At any step of your own turn: some players talk in a call and don't use the chat. */
function endTurn(move: Move): Verdict {
  const { state, side } = move;
  const waitingFor = sideToAct(state);
  if (waitingFor === null) return reject("wrong_phase");
  // While the other side answers, or on its turn, there is nothing of yours to end.
  if (state.turn !== side || waitingFor !== side) return reject("not_your_turn");
  closeAnswered(state);
  passTurn(move);
  return null;
}

/** Going on with the turn without accepting the answer accepts it. */
function closeAnswered(state: Mutable<GameState>): void {
  if (state.phase === "reviewing") closeQuestion(state, "accepted");
}

/** Rejects a step taken in another phase or by the side that isn't expected to act. */
function outOfTurn({ state, side }: Move, phase: Phase): Verdict {
  if (state.phase !== phase) return reject("wrong_phase");
  return sideToAct(state) === side ? null : reject("not_your_turn");
}

/**
 * Naming any of the 24 is a guess the asker must confirm with a "guess" action.
 * Checking only the secret would tell the asker whether they are right.
 */
function checkQuestion(state: GameState, text: string): Verdict {
  if (isBlank(text)) return reject("empty_message");
  const characters = state.characters.filter((id) => mentions(text, namesOf(state, id)));
  return characters.length > 0 ? { code: "guess_needs_confirmation", characters } : null;
}

const namesOf = (state: GameState, id: string | null): readonly string[] =>
  (id !== null && state.names[id]) || [];

function question(state: Mutable<GameState>): Mutable<QuestionEntry> {
  const open = openQuestion(state);
  if (!open) throw new Error("No open question");
  return open as Mutable<QuestionEntry>;
}

function closeQuestion(state: Mutable<GameState>, outcome: QuestionOutcome): void {
  question(state).outcome = outcome;
}

function acceptAnswer(move: Move): void {
  closeQuestion(move.state, "accepted");
  move.events.push({ type: "accepted", side: move.state.turn });
  enter(move, "lowering");
}

/** Every step has its own clock when a timer is on. */
function enter({ state, now }: Move, phase: Phase): void {
  state.phase = phase;
  state.deadline = state.timerMinutes === null ? null : now + state.timerMinutes * 60_000;
}

function passTurn(move: Move): void {
  const { state } = move;
  if (state.turn === state.aiSide && !state.aiLoweredThisTurn && !nothingLearned(state)) {
    state.aiIdleTurns += 1;
  }
  if (state.aiIdleTurns >= IDLE_AI_TURNS_DRAW) end(move, null, "no_discards");
  else startTurn(move, otherSide(state.turn));
}

/** Such a turn gave the AI nothing to discard with, so it doesn't count as idle. */
function nothingLearned(state: GameState): boolean {
  const questions = state.history.filter(
    (entry) => entry.type === "question" && entry.turnNumber === state.turnNumber,
  ) as QuestionEntry[];
  return questions.length > 0 && questions.every(({ outcome }) => outcome === "unknown" || outcome === "unclear");
}

function startTurn(move: Move, side: Side): void {
  const { state, events } = move;
  state.turn = side;
  state.turnNumber += 1;
  state.invalidCount = 0;
  state.clarifyCount = 0;
  state.aiLoweredThisTurn = false;
  events.push({ type: "turnStarted", side, turnNumber: state.turnNumber });
  enter(move, "asking");
}

function end({ state, side, events }: Move, winner: Side | null, reason: EndReason): void {
  const result = { winner, reason, ...(reason === "reported" && { reportedBy: side }) };
  state.phase = "ended";
  state.deadline = null;
  state.result = result;
  events.push({ type: "ended", result });
}
