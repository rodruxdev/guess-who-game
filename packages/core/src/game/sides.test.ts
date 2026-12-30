import { describe, expect, it } from "vitest";
import { summarize, turnSummaryAround, turnViewAround, viewFor } from "./index";
import { type Driver, newGame, started } from "./testing";

const ask = { type: "ask", text: "Tall?" } as const;
const readyAsk = { type: "askReady", question: "kind:human" } as const;
const answer = { type: "answer", text: "Yes" } as const;

/** Every "player" becomes "rival" and the opposite, wherever they are, so a new field can't be forgotten. */
const swapped = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value).replace(/"(player|rival)"/g, (side) => (side === '"player"' ? '"rival"' : '"player"')),
  );

/** With questions and guesses of both sides. */
const played = () =>
  started()
    .playTurn(3)
    .do("rival", { type: "guess", character: "id-09" })
    .do("player", { type: "guess", character: "id-08" })
    .playTurn();

const games: [string, () => Driver][] = [
  ["choosing", () => newGame().do("rival", { type: "choose", character: "id-00" })],
  ["waiting for a question", played],
  ["waiting for an answer", () => played().do("player", ask)],
  ["reviewing", () => played().do("player", ask).do("rival", answer)],
  ["with a ready-made question", () => played().do("player", readyAsk)],
  ["with its answer", () => played().do("player", readyAsk).do("rival", { type: "answerReady", answer: "no" })],
  ["in call mode", () => started({ callMode: true }).do("rival", { type: "guess", character: "id-09" })],
  ["won by the player", () => played().do("player", { type: "guess", character: "id-00" })],
  ["won by the rival", () => played().do("player", { type: "surrender" })],
  ["ended without a winner", () => played().do("rival", { type: "report" })],
];

describe("for the second person, who is also the player on their screen", () => {
  it.each(games)("turns the view around in a game %s", (_, play) => {
    const theirs = viewFor(play().state, "rival");
    const turned = turnViewAround(theirs);
    expect(turned.side).toBe("player");
    expect(turned).toEqual(swapped(theirs));
    expect(turnViewAround(turned)).toEqual(theirs);
  });

  it.each(games.slice(-3))("turns the summary around in a game %s", (_, play) => {
    const summary = summarize(play().state, [1])!;
    const turned = turnSummaryAround(summary);
    expect(turned.secrets).toEqual({ player: "id-00", rival: "id-05" });
    expect(turned).toEqual(swapped(summary));
    expect(turnSummaryAround(turned)).toEqual(summary);
  });
});
