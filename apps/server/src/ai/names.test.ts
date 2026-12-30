import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createAvatarAdapter } from "@whox-that/core/characters";
import { contextFor, play, startedWith } from "@whox-that/core/rival/testing";
import { describe, expect, it } from "vitest";
import { createFakeRival, says } from "./testing";

const { characters: pool } = await createAvatarAdapter().loadSet();
const questions = JSON.parse(
  await readFile(join(import.meta.dirname, "../../evals/questions.json"), "utf8"),
) as readonly { readonly character: string; readonly question: string }[];

/** What the rival does when its character is this one and the model always writes this text. */
async function writes(name: string, text: string) {
  const own = pool.find((character) => character.name === name)!;
  const characters = [own, ...pool.filter((character) => character !== own).slice(0, 23)];
  const state = play(startedWith("player", { player: own.id, rival: own.id }, characters), [
    "player",
    { type: "ask", text: "Well?" },
  ]);
  const { rival, calls } = createFakeRival([() => says({ reply: { type: "answer", meaning: "yes", text } })]);
  const result = await rival.answer(contextFor(state, characters)).catch((error: Error) => error.message);
  return { result, calls };
}

describe("a normal text", () => {
  it("is never refused: the questions of the evals", async () => {
    expect(questions.length).toBeGreaterThanOrEqual(150);
    for (const { character, question } of questions) {
      const { result, calls } = await writes(character, question);
      expect(result).toEqual({ type: "answer", text: question });
      expect(calls).toHaveLength(1);
    }
  });

  it.each([
    ["Mai", "Não, ela não fala muito. É mais calada que os outros, quase nunca ri e luta com facas a mais de 10 m."],
    ["Jet", "Sí, es un objeto: lleva una brizna de trigo en la boca, y pelea con 2 ganchos de 1 m o más."],
    ["Bato", "Sim, tem barba e uma cicatriz de queimadura. Já esteve no polo sul, e a 1ª viagem foi há 2 ou 3 anos."],
    ["Teo", "Yes, but it isn't a chair with 4 legs: it has 2 big wheels, and he flies with it at 100 km/h or so."],
    ["Koh", "Sim! 🔥 Rouba o rosto de quem mostra emoção 😱, e mora no mundo dos espíritos há mais de 900 anos…"],
    ["The Boulder", "Yes, they throw boulders in a fight, and they talk about themselves all the time."],
  ])("isn't refused for %s: %s", async (character, text) => {
    expect((await writes(character, text)).result).toEqual({ type: "answer", text });
  });
});

describe("a name in another form", () => {
  it.each([
    ["Toph Beifong", "It's h-p-o-T"],
    ["June", "Yes, J u n e"],
    ["Zuko", "Sí, y también es el Espíritu Azul"],
    ["The Painted Lady", "É a dama pintada"],
  ])("fails the second time for %s: %s", async (character, text) => {
    const { result, calls } = await writes(character, text);

    expect(result).toBe("named_character");
    expect(calls.map(({ result }) => result)).toEqual(["named_character", "named_character"]);
    // The numbers of the calls go to the log.
    expect(JSON.stringify(calls)).not.toContain(text);
    expect(JSON.stringify(calls)).not.toContain(character);
  });
});
