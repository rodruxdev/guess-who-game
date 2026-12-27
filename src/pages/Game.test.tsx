import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { CHARACTER_IDS, ENDPOINT } from "../constants";

// Characterization of the original game. Written against the 2023 toolchain and
// kept free of tool-specific helpers so that it can run on either side of an upgrade.

const get = vi.hoisted(() =>
  vi.fn<(url: string) => Promise<{ data: unknown }>>()
);
vi.mock("axios", () => ({ default: { get } }));

const namesById = new Map(
  CHARACTER_IDS.map((id, index) => [id, `Person-${index + 1}.`])
);
const affiliations = [
  "Fire Nation",
  "Water Tribe",
  "Earth Kingdom",
  "Air Nomads",
  undefined,
];

const card = (name: string) =>
  screen
    .getAllByAltText(name)
    .map((image) => image.closest("button"))
    .find((button) => button !== null) as HTMLButtonElement;
const front = (name: string) => card(name).children[0]!;
const back = (name: string) => card(name).children[1]!;
const isDown = (name: string) => {
  const frontDown = front(name).classList.contains("card__front--down");
  const backDown = back(name).classList.contains("card__back--down");
  expect(backDown).toBe(frontDown);
  return frontDown;
};
const button = (name: string) =>
  screen.getByText<HTMLButtonElement>(name, { selector: "button" });
const title = () => document.querySelector("h1")?.textContent;

const renderLoadedGame = async () => {
  render(<App />);
  await screen.findByAltText("Person-1.");
};
const startGameAs = (name: string) => {
  fireEvent.click(card(name));
  fireEvent.click(button("Inicia el juego"));
};

describe("Game", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation((url: string) => {
      const id = url.replace(ENDPOINT, "");
      return Promise.resolve({
        data: {
          _id: id,
          name: namesById.get(id),
          photoUrl: `https://images.test/${id}.png`,
          affiliation: affiliations[CHARACTER_IDS.indexOf(id)],
        },
      });
    });
  });

  it("loads every character from the API and shows its picture and element colour", async () => {
    await renderLoadedGame();

    expect(get.mock.calls.map(([url]) => url)).toEqual(
      CHARACTER_IDS.map((id) => `${ENDPOINT}${id}`)
    );
    for (const [id, name] of namesById) {
      expect(screen.getByAltText(name).getAttribute("src")).toBe(
        `https://images.test/${id}.png`
      );
      expect(isDown(name)).toBe(false);
    }
    expect(front("Person-1.").classList.contains("bg-red")).toBe(true);
    expect(front("Person-2.").classList.contains("bg-dark-blue")).toBe(true);
    expect(front("Person-3.").classList.contains("bg-green")).toBe(true);
    expect(front("Person-4.").classList.contains("bg-yellow")).toBe(true);
    expect(front("Person-5.").classList.contains("bg-yellow")).toBe(true);
  });

  it("enables start only after a character is selected", async () => {
    await renderLoadedGame();
    expect(title()).toBe("SELECCIONA TU PERSONAJE:");
    expect(button("Inicia el juego").disabled).toBe(true);

    fireEvent.click(card("Person-2."));

    expect(isDown("Person-2.")).toBe(false);
    expect(screen.getAllByAltText("Person-2.")).toHaveLength(2);
    expect(button("Inicia el juego").disabled).toBe(false);

    fireEvent.click(button("Inicia el juego"));
    expect(title()).toBe("ADIVINA QUIÉN? - AVATAR EL ÚLTIMO MAESTRO DEL AIRE");
  });

  it("flips a card down and back up while playing", async () => {
    await renderLoadedGame();
    startGameAs("Person-1.");

    fireEvent.click(card("Person-3."));
    expect(isDown("Person-3.")).toBe(true);
    expect(isDown("Person-4.")).toBe(false);

    fireEvent.click(card("Person-3."));
    expect(isDown("Person-3.")).toBe(false);
  });

  it("raises all cards on reset and keeps the game going", async () => {
    await renderLoadedGame();
    startGameAs("Person-1.");
    fireEvent.click(card("Person-3."));
    fireEvent.click(card("Person-4."));

    fireEvent.click(button("Reinicia el tablero"));

    for (const name of namesById.values()) {
      expect(isDown(name)).toBe(false);
    }
    expect(screen.getAllByAltText("Person-1.")).toHaveLength(2);
    expect(title()).toBe("ADIVINA QUIÉN? - AVATAR EL ÚLTIMO MAESTRO DEL AIRE");
  });

  it("returns to character selection with a clean board", async () => {
    await renderLoadedGame();
    startGameAs("Person-1.");
    fireEvent.click(card("Person-3."));

    fireEvent.click(button("Selecciona tu personaje"));

    expect(title()).toBe("SELECCIONA TU PERSONAJE:");
    expect(isDown("Person-3.")).toBe(false);
    expect(screen.getAllByAltText("Person-1.")).toHaveLength(1);
    expect(button("Inicia el juego").disabled).toBe(true);
  });
});
