import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardScene } from "./BoardScene";
import { CardList } from "./flat/CardList";
import { FallbackBoard } from "./flat/FallbackBoard";
import type { BoardProps } from "./types";

const props = (changes: Partial<BoardProps> = {}): BoardProps => ({
  cards: Array.from({ length: 24 }, (_, i) => ({
    id: `c${i}`,
    name: `Person ${i}`,
    pictureUrl: i === 0 ? "https://example.test/0.png" : null,
    down: i === 1,
  })),
  rivalCards: Array.from({ length: 24 }, (_, i) => ({ down: i < 3 })),
  clickable: new Set([0, 1, 2, 6]),
  onToggleCard: vi.fn(),
  highlighted: null,
  turn: "player",
  view: "game",
  layout: "desktop",
  reducedMotion: false,
  strings: {
    playerBoard: "Your cards",
    cardLabel: (name, down) => `${name}, ${down ? "down" : "up"}`,
    rivalBoard: (up, total) => `Rival: ${up} of ${total} up`,
    up: "Up",
    down: "Down",
  },
  ...changes,
});
const card = (name: string) => screen.getByRole("button", { name });

describe.each([
  ["fallback board", FallbackBoard],
  ["list view", CardList],
])("%s", (_, Component) => {
  it("has a button with name and state for every card", () => {
    render(<Component {...props()} />);
    const board = screen.getByRole("group", { name: "Your cards" });
    expect(within(board).getAllByRole("button")).toHaveLength(24);
    expect(card("Person 0, up")).toBeInTheDocument();
    expect(card("Person 1, down")).toBeInTheDocument();
  });

  it("reports clicks on usable cards only", async () => {
    const given = props();
    render(<Component {...given} />);
    await userEvent.click(card("Person 1, down"));
    await userEvent.click(card("Person 5, up"));
    expect(given.onToggleCard).toHaveBeenCalledExactlyOnceWith(1);
    expect(card("Person 5, up")).toHaveAttribute("aria-disabled", "true");
  });

  it("shows the name until the picture has loaded, and again if it fails", () => {
    const { container } = render(<Component {...props()} />);
    const picture = container.querySelector(".gw-picture");
    const image = container.querySelector("img");
    if (!picture || !image) throw new Error("No picture");
    expect(image).toHaveAttribute("crossorigin", "anonymous");
    expect(picture).toHaveAttribute("data-state", "name");
    fireEvent.load(image);
    expect(picture).toHaveAttribute("data-state", "picture");
    fireEvent.error(image);
    expect(container.querySelector("img")).toBeNull();
    expect(within(picture as HTMLElement).getByText("Person 0")).toBeInTheDocument();
  });

  it("marks the highlighted card", () => {
    render(<Component {...props({ highlighted: 2 })} />);
    expect(card("Person 2, up")).toHaveAttribute("aria-current", "true");
  });
});

describe("fallback board", () => {
  it("moves with the arrow keys along its own columns and uses Enter", async () => {
    const given = props();
    const { rerender } = render(<FallbackBoard {...given} />);
    await userEvent.tab();
    expect(card("Person 0, up")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(card("Person 6, up")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(given.onToggleCard).toHaveBeenCalledExactlyOnceWith(6);
    rerender(<FallbackBoard {...given} layout="portrait" />);
    await userEvent.keyboard("{Home}{ArrowDown}");
    expect(card("Person 4, up")).toHaveFocus();
  });

  it("shows only positions on the rival's board", () => {
    render(<FallbackBoard {...props()} />);
    const rival = screen.getByRole("img", { name: "Rival: 21 of 24 up" });
    const backs = [...rival.querySelectorAll(".gw-back")];
    expect(rival).toHaveTextContent("");
    /* seen from behind, the first positions are at the end */
    expect(backs.map((back) => back.getAttribute("data-down"))).toEqual([
      ...Array<string>(21).fill("false"),
      ...Array<string>(3).fill("true"),
    ]);
  });
});

describe("board scene without WebGL", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses the fallback and says so once", async () => {
    const onReady = vi.fn();
    const onUnavailable = vi.fn();
    const given = props();
    const { rerender } = render(
      <BoardScene {...given} onReady={onReady} onUnavailable={onUnavailable} />,
    );
    rerender(<BoardScene {...given} turn="rival" onReady={onReady} onUnavailable={onUnavailable} />);
    expect(onUnavailable).toHaveBeenCalledExactlyOnceWith("no-webgl");
    expect(onReady).toHaveBeenCalledOnce();
    await userEvent.click(card("Person 0, up"));
    expect(given.onToggleCard).toHaveBeenCalledExactlyOnceWith(0);
  });
});
