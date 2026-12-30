import { describe, expect, it } from "vitest";
import { summarize, viewFor } from "./index";
import { type Driver, newGame, other, started } from "./testing";

const MINUTE = 60_000;
const ask = { type: "ask", text: "Long hair?" } as const;
const answer = { type: "answer", text: "Yes" } as const;
const dontKnow = { type: "dontKnow" } as const;
const invalid = { type: "invalidMessage" } as const;
const tick = { type: "tick" } as const;
const claimWin = { type: "claimWin" } as const;
const surrender = { type: "surrender" } as const;
const report = { type: "report" } as const;
const wrongGuess = { type: "guess", character: "id-09" } as const;
const resultOf = (game: Driver) => viewFor(game.state, "player").result;

/** The current side asks and the other doesn't know, `times` times. */
function unknowns(game: Driver, times: number): Driver {
  const asker = game.state.turn;
  for (let i = 0; i < times; i++) game.do(asker, ask).do(other(asker), dontKnow);
  return game;
}

function playTurns(game: Driver, times: number): Driver {
  for (let i = 0; i < times; i++) game.playTurn();
  return game;
}

describe("I don't know", () => {
  it("lets the asker ask something else in the same turn", () => {
    const game = started().do("player", ask).do("rival", dontKnow);
    expect(game.events).toEqual([{ type: "didNotKnow", side: "rival", count: 1 }]);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "player",
      turnNumber: 1,
      messageCount: 2,
      other: { unknownCount: 1 },
      own: { unknownCount: 0 },
      history: [{ outcome: "unknown", answers: [] }],
    });
  });

  it("can also reply to a request for a better answer", () => {
    const game = started().do("player", ask).do("rival", answer);
    game.do("player", { type: "requestBetter" }).do("rival", dontKnow);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "asking", turn: "player" });
  });

  it("offers surrender to that player from the 5th in an AI game, counted over the whole game", () => {
    const game = playTurns(unknowns(started({ mode: "ai" }), 4), 2);
    game.rejects("rival", surrender, "surrender_not_offered");
    expect(viewFor(game.state, "rival").own.canSurrender).toBe(false);
    unknowns(game, 1).rejects("player", surrender, "surrender_not_offered");
    expect(viewFor(game.state, "rival").own.canSurrender).toBe(true);
    expect(viewFor(game.state, "player").own.canSurrender).toBe(false);
    game.do("rival", surrender);
    const result = { winner: "player", reason: "surrender" };
    expect(game.events).toEqual([{ type: "ended", result }]);
    expect(resultOf(game)).toEqual(result);
  });

  it("draws at the 10th from the same player, not at 10 between both", () => {
    const game = unknowns(started(), 9).playTurn();
    unknowns(game, 9).playTurn();
    expect(resultOf(game)).toBeNull();
    unknowns(game, 1);
    expect(resultOf(game)).toEqual({ winner: null, reason: "unknown_answers" });
  });
});

/** A game between people at every step after the start, with the player's turn. */
const stepsAgainstAPerson: [string, () => Driver][] = [
  ["asking", () => started()],
  ["answering", () => started().do("player", ask)],
  ["reviewing", () => started().do("player", ask).do("rival", answer)],
  ["lowering", () => started().round()],
  ["calling", () => started({ callMode: true })],
];

describe("giving up against a person", () => {
  it.each(stepsAgainstAPerson)("is a loss at once while %s, also out of turn", (phase, at) => {
    for (const side of ["player", "rival"] as const) {
      const game = at();
      expect(viewFor(game.state, side)).toMatchObject({ phase, own: { canSurrender: true } });
      game.do(side, surrender);
      const result = { winner: other(side), reason: "surrender" };
      expect(game.events).toEqual([{ type: "ended", result }]);
      expect(viewFor(game.state, side)).toMatchObject({ phase: "ended", result, own: { canSurrender: false } });
    }
  });

  it("needs a game that has started", () => {
    const game = newGame().rejects("player", surrender, "surrender_not_offered");
    expect(viewFor(game.state, "player").own.canSurrender).toBe(false);
  });
});

describe("leaving with a report", () => {
  it.each(stepsAgainstAPerson)("ends the game without a winner while %s, and both know who did it", (_, at) => {
    for (const side of ["player", "rival"] as const) {
      const game = at().do(side, report);
      const result = { winner: null, reason: "reported", reportedBy: side };
      expect(game.events).toEqual([{ type: "ended", result }]);
      expect(resultOf(game)).toEqual(result);
    }
  });

  it("needs a game between people that has started", () => {
    newGame().rejects("player", report, "wrong_phase");
    started({ mode: "ai" }).rejects("player", report, "human_games_only");
  });
});

describe("AI games", () => {
  const ai = () => started({ mode: "ai" });

  it("draws after 3 AI turns in a row without discards", () => {
    const game = playTurns(ai(), 5);
    expect(resultOf(game)).toBeNull();
    game.playTurn();
    expect(resultOf(game)).toEqual({ winner: null, reason: "no_discards" });
  });

  it("starts that count again when the AI lowers a card", () => {
    const game = playTurns(ai(), 5).playTurn(0);
    playTurns(game, 5);
    expect(resultOf(game)).toBeNull();
    game.playTurn();
    expect(resultOf(game)?.reason).toBe("no_discards");
  });

  it("doesn't count the player's turns, nor AI turns that only got I don't know", () => {
    const game = ai().playTurn();
    for (let i = 0; i < 4; i++) unknowns(game, 1).do("rival", wrongGuess).playTurn();
    expect(resultOf(game)).toBeNull();
    // The same turns without the "I don't know" do count.
    for (let i = 0; i < 2; i++) game.do("rival", wrongGuess).playTurn();
    expect(resultOf(game)).toBeNull();
    game.do("rival", wrongGuess);
    expect(resultOf(game)?.reason).toBe("no_discards");
  });

  it("doesn't draw for lack of discards against a person", () => {
    expect(resultOf(playTurns(started(), 12))).toBeNull();
  });

  it("works with the AI on either side", () => {
    const game = playTurns(started({ mode: "ai", aiSide: "player" }), 5);
    expect(resultOf(game)?.reason).toBe("no_discards");
  });

  it("draws at the message limit, counting both sides, clarifications and invalid messages", () => {
    const game = started({ mode: "ai", messageLimit: 6 });
    game.do("player", invalid).do("player", ask).do("rival", answer);
    game.do("player", { type: "requestBetter" }).do("rival", answer);
    expect(resultOf(game)).toBeNull();
    game.do("player", { type: "accept" }).do("player", { type: "endTurn" }).do("rival", ask);
    expect(viewFor(game.state, "player")).toMatchObject({ messageCount: 6, messageLimit: 6 });
    expect(resultOf(game)).toEqual({ winner: null, reason: "message_limit" });
  });

  it("has a limit of 100 messages by default, and none against a person", () => {
    expect(viewFor(ai().state, "player").messageLimit).toBe(100);
    const game = playTurns(started(), 60);
    expect(viewFor(game.state, "player")).toMatchObject({ messageLimit: null, messageCount: 120 });
    expect(resultOf(game)).toBeNull();
  });

  it("passes the turn after 3 invalid messages in one turn", () => {
    const game = ai().do("player", invalid);
    expect(game.events).toEqual([{ type: "invalidMessage", side: "player" }]);
    game.do("player", ask).do("rival", dontKnow).do("player", invalid);
    expect(viewFor(game.state, "player")).toMatchObject({ turn: "player", invalidCount: 2 });
    game.do("player", ask).do("rival", answer).do("player", invalid);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "rival",
      invalidCount: 0,
      messageCount: 7,
    });
    expect(viewFor(game.state, "player").history.at(-1)).toMatchObject({ outcome: "accepted" });
  });

  it("doesn't let invalid answers skip the asker's turn", () => {
    const game = ai().playTurn().do("rival", ask);
    for (let i = 0; i < 4; i++) game.do("player", invalid);
    expect(viewFor(game.state, "player")).toMatchObject({ phase: "answering", turn: "rival" });
    game.rejects("rival", invalid, "not_your_turn");
  });

  it("rejects invalid messages against a person", () => {
    started().rejects("player", invalid, "ai_games_only");
  });
});

describe("disconnecting", () => {
  it("lets the rival claim the win after 2 minutes, or keep waiting", () => {
    const game = started();
    game.rejects("rival", claimWin, "claim_not_available").do("player", { type: "disconnect" });
    expect(game.events).toEqual([{ type: "disconnected", side: "player" }]);
    expect(viewFor(game.state, "rival")).toMatchObject({
      other: { connected: false },
      claimWinAt: game.now + 2 * MINUTE,
    });
    expect(viewFor(game.state, "player").claimWinAt).toBeNull();
    game.now += 2 * MINUTE - 1;
    game.rejects("rival", claimWin, "claim_not_available");
    game.now += 1;
    game.rejects("player", claimWin, "claim_not_available").do("rival", claimWin);
    const result = { winner: "rival", reason: "claimed" };
    expect(game.events).toEqual([{ type: "ended", result }]);
    expect(resultOf(game)).toEqual(result);
  });

  it("starts the 2 minutes again after reconnecting", () => {
    const game = started().rejects("player", { type: "reconnect" }, "connection_unchanged");
    game.do("player", { type: "disconnect" });
    game.now += MINUTE;
    game.rejects("player", { type: "disconnect" }, "connection_unchanged");
    game.do("player", { type: "reconnect" });
    expect(game.events).toEqual([{ type: "reconnected", side: "player" }]);
    game.now += MINUTE;
    game.rejects("rival", claimWin, "claim_not_available").do("player", { type: "disconnect" });
    game.now += MINUTE;
    game.rejects("rival", claimWin, "claim_not_available");
  });

  it("gives nothing to claim before the start", () => {
    const game = newGame().do("player", { type: "disconnect" });
    game.do("player", { type: "choose", character: "id-05" });
    game.do("rival", { type: "choose", character: "id-00" });
    game.now += 2 * MINUTE;
    expect(viewFor(game.state, "rival").claimWinAt).toBeNull();
    game.rejects("rival", claimWin, "claim_not_available");
  });

  it("doesn't let a disconnected side claim, nor anyone in an AI game", () => {
    const game = started().do("player", { type: "disconnect" }).do("rival", { type: "disconnect" });
    game.now += 5 * MINUTE;
    game.rejects("rival", claimWin, "claim_not_available");
    const ai = started({ mode: "ai" }).do("player", { type: "disconnect" });
    ai.now += 5 * MINUTE;
    ai.rejects("rival", claimWin, "claim_not_available");
  });
});

describe("step timer", () => {
  it.each([1, 2, 5] as const)("gives each step %i minute(s)", (timerMinutes) => {
    const game = started({ timerMinutes });
    const step = timerMinutes * MINUTE;
    const deadline = () => viewFor(game.state, "player").deadline;
    expect(deadline()).toBe(game.now + step);
    game.now += step - 1;
    game.rejects("player", tick, "not_due").do("player", ask);
    expect(deadline()).toBe(game.now + step);
    game.now += 10;
    game.do("player", { type: "setCard", position: 0, down: true });
    expect(deadline()).toBe(game.now - 10 + step);
    game.do("rival", answer).now += 10;
    game.do("player", { type: "requestBetter" });
    expect(deadline()).toBe(game.now + step);
  });

  it("never times out when off, nor while choosing", () => {
    for (const game of [started(), newGame({ timerMinutes: 1 })]) {
      game.now += 1e9;
      expect(viewFor(game.state, "player").deadline).toBeNull();
      game.rejects("player", tick, "not_due");
    }
  });

  it("passes the turn when nobody asks, and 2 in a row allow a claim", () => {
    const game = started({ timerMinutes: 1 });
    game.now += MINUTE;
    game.do("rival", tick);
    expect(game.events).toEqual([
      { type: "timedOut", side: "player", phase: "asking" },
      { type: "turnStarted", side: "rival", turnNumber: 2 },
    ]);
    expect(viewFor(game.state, "rival").other.missedTurns).toBe(1);
    game.do("rival", wrongGuess).rejects("rival", claimWin, "claim_not_available");
    game.now += MINUTE;
    game.do("player", tick);
    expect(viewFor(game.state, "rival").claimWinAt).toBe(0);
    game.rejects("player", claimWin, "claim_not_available").do("rival", claimWin);
    expect(resultOf(game)).toEqual({ winner: "rival", reason: "claimed" });
  });

  it("forgets missed turns once that side plays in time", () => {
    const game = started({ timerMinutes: 1 });
    game.now += MINUTE;
    game.do("player", tick);
    expect(viewFor(game.state, "player").own.missedTurns).toBe(1);
    game.do("rival", ask).do("player", answer);
    expect(viewFor(game.state, "player").own.missedTurns).toBe(0);
  });

  it("gives the turn back to the asker when nobody answers", () => {
    const game = started({ timerMinutes: 1 });
    for (const missedTurns of [1, 2]) {
      game.do("player", ask).now += MINUTE;
      game.do("player", tick);
      const view = viewFor(game.state, "player");
      expect(view).toMatchObject({ phase: "asking", turn: "player", other: { missedTurns } });
      expect(view.history.at(-1)).toMatchObject({ outcome: "unanswered" });
    }
    game.do("player", claimWin);
    expect(resultOf(game)?.winner).toBe("player");
  });

  it("keeps the earlier answer when a better one never comes", () => {
    const game = started({ timerMinutes: 1 }).do("player", ask).do("rival", answer);
    game.do("player", { type: "requestBetter" }).now += MINUTE;
    game.do("player", tick);
    const view = viewFor(game.state, "player");
    expect(view).toMatchObject({ phase: "lowering", other: { missedTurns: 1 } });
    expect(view.history.at(-1)).toMatchObject({ answers: ["Yes"], outcome: "accepted" });
  });

  it("accepts the answer and then passes when the asker stops, without a missed turn", () => {
    const game = started({ timerMinutes: 1 }).do("player", ask).do("rival", answer);
    game.now += MINUTE;
    game.do("rival", tick);
    expect(viewFor(game.state, "player").phase).toBe("lowering");
    game.now += MINUTE;
    game.do("rival", tick);
    expect(viewFor(game.state, "player")).toMatchObject({
      phase: "asking",
      turn: "rival",
      own: { missedTurns: 0 },
    });
  });
});

describe("after the end", () => {
  it("shows the other side's character, only then", () => {
    const game = started();
    const shown = () => [
      viewFor(game.state, "player").other.secret,
      viewFor(game.state, "rival").other.secret,
    ];
    expect(shown()).toEqual([null, null]);
    game.do("player", { type: "guess", character: "id-00" });
    expect(shown()).toEqual(["id-00", "id-05"]);
  });

  it("summarizes both characters, the history and the answers the caller marked", () => {
    const game = playTurns(started(), 2);
    expect(summarize(game.state, [1])).toBeNull();
    game.do("player", { type: "guess", character: "id-00" });
    const { history } = viewFor(game.state, "player");
    // 3 is a guess and 99 doesn't exist: neither can be marked.
    expect(summarize(game.state, [2, 3, 99])).toEqual({
      result: { winner: "player", reason: "correct_guess" },
      secrets: { player: "id-05", rival: "id-00" },
      history: [
        { ...history[0], markedAsNotMatching: false },
        { ...history[1], markedAsNotMatching: true },
        history[2],
      ],
    });
  });

  it("has no characters to show if a side left before choosing", () => {
    const game = newGame({ mode: "ai" }).do("player", { type: "abandon" });
    expect(summarize(game.state)?.secrets).toEqual({ player: null, rival: null });
  });
});
