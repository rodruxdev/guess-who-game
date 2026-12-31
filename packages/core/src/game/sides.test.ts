import { describe, expect, it } from "vitest";
import { summarize, turnSummaryAround, turnViewAround, UNKNOWN_DRAW, viewFor } from "./index";
import { type Driver, newGame, started } from "./testing";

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

/** The rival never knew the answer. */
function drawn(): Driver {
  const game = played();
  for (let times = 0; times < UNKNOWN_DRAW; times++) game.ask().do("rival", { type: "dontKnow" });
  return game;
}

const games: [string, () => Driver][] = [
  ["choosing", () => newGame().do("rival", { type: "choose", character: "id-00" })],
  ["waiting for a question", played],
  ["waiting for an answer", () => played().ask()],
  ["with the answer", () => played().round()],
  ["in call mode", () => started({ callMode: true }).do("rival", { type: "guess", character: "id-09" })],
  ["won by the player", () => played().do("player", { type: "guess", character: "id-00" })],
  ["won by the rival", () => played().do("player", { type: "surrender" })],
  ["ended without a winner", drawn],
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
