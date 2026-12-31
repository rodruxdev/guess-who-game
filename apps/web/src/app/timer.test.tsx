import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyAction, type GameState } from "@whox-that/core/game";
import { play } from "@whox-that/core/rival/testing";
import { ANA, button, friendStarted, isBlocked, openRoom, others, said } from "./testing";
import { NOTICE_ID } from "./ui/SendButton";

// The time also goes on by itself, because the page and the test wait for each other.
beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const PLAYING = { state: "playing" } as const;
/** In all of these, the time of the step is over at the minute 1 of the server. */
const MY_TURN = friendStarted({ timerMinutes: 1 });
const THEIR_TURN = play(MY_TURN, ["player", { type: "endTurn" }]);
const I_ASKED = play(MY_TURN, ["player", { type: "askReady", question: "ageGroup:elder" }]);
/** The server goes on without who should act. The next step ends a minute later. */
function timeOver(state: GameState): GameState {
  const result = applyAction(state, "player", { type: "tick" }, { now: state.deadline! });
  if (!result.ok) throw new Error(result.rejection.code);
  return result.state;
}
const HOUR = 60 * 60_000;
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

/** The clock that can be seen. */
const clock = () => screen.queryByText(/\d:\d\d/);
/** What a screen reader hears about the time. */
const heard = () => screen.queryByText(/for this step|seconds left/)?.textContent ?? null;
const log = () => screen.getByRole("log");
const topic = (name: string) => screen.getByRole("radio", { name });
/** At this second before the end of the step, with almost a second until the next one. */
const openAt = (seconds: number, state = MY_TURN, options: { small?: boolean } = {}) =>
  openRoom({ ...PLAYING, sentAt: state.deadline! - seconds * 1_000 + 50 }, state, options);

describe("the countdown of a step", () => {
  it.each([-HOUR, HOUR])("is right on a computer whose clock is wrong by %i ms", async (wrong) => {
    vi.setSystemTime(MY_TURN.deadline! + wrong);
    await openAt(42);
    expect(clock()).toHaveTextContent(/^0:42 left$/);
    // Somebody corrects it in the middle.
    vi.setSystemTime(MY_TURN.deadline!);
    wait(1_000);
    expect(clock()).toHaveTextContent(/^0:41 left$/);
    // A screen reader doesn't read each second.
    expect(clock()!.closest("[aria-live], [role=status], [role=log]")).toBeNull();
  });

  it("says in words and with more weight that the last 15 seconds are here", async () => {
    await openAt(16);
    expect(clock()).not.toHaveClass("font-semibold");
    wait(1_000);
    expect(clock()).toHaveTextContent(/^Only 0:15 left$/);
    expect(clock()).toHaveClass("font-semibold");
  });

  it("stops at zero, and only the server ends the step", async () => {
    const { user, server } = await openAt(2);
    await user.click(topic("Clothes"));
    wait(10_000);
    expect(clock()).toHaveTextContent(/^0:00$/);
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
    // The person can still try it.
    expect(isBlocked(button("Does your character wear a necklace?"))).toBe(false);
    expect(server.names()).toEqual(["watch"]);
    await server.showRoom({ ...PLAYING, sentAt: MY_TURN.deadline! }, timeOver(MY_TURN));
    expect(clock()).toHaveTextContent(/^1:00 left$/);
    expect(screen.getByRole("status")).toHaveTextContent("Koala's turn");
  });

  it("is told to a screen reader at the start of my step, and once more at 15 seconds", async () => {
    const { server } = await openAt(60);
    expect(heard()).toBe("You have 1 minute for this step.");
    expect(screen.getByText(heard()!)).toHaveAttribute("aria-live", "polite");
    wait(40_000);
    expect(heard()).toBe("You have 1 minute for this step.");
    for (const ms of [5_000, 1_000, 9_000]) {
      wait(ms);
      expect(heard()).toBe("Only 15 seconds left");
    }
    await server.showRoom({ ...PLAYING, sentAt: 60_000 }, timeOver(MY_TURN));
    expect(heard()).toBeNull();
    await server.showRoom({ ...PLAYING, sentAt: 120_000 }, timeOver(timeOver(MY_TURN)));
    expect(heard()).toBe("You have 1 minute for this step.");
  });

  it("says how much is left after a reload, and nothing in the step of the friend", async () => {
    const { unmount } = await openAt(12);
    expect(heard()).toBe("You have 12 seconds for this step.");
    wait(5_000);
    expect(heard()).toBe("You have 12 seconds for this step.");
    unmount();
    await openAt(42, I_ASKED);
    expect(clock()).toHaveTextContent("0:42 left");
    expect(heard()).toBeNull();
    wait(30_000);
    expect(heard()).toBeNull();
  });

  it("is over the board of a small screen, next to the turn", async () => {
    await openAt(42, MY_TURN, { small: true });
    const shown = screen.getAllByText("0:42 left").filter((element) => !element.closest("[inert]"));
    expect(shown).toHaveLength(1);
    expect(shown[0]!.closest("div:has(> [role=status])")).not.toBeNull();
  });

  it("isn't there without a timer", async () => {
    await openRoom(PLAYING, friendStarted());
    expect(clock()).toBeNull();
    expect(heard()).toBeNull();
  });
});

describe("a missed turn", () => {
  const messages = [said("player", "One")];
  const turn = (side: "player" | "rival") =>
    ({ id: "m2", role: "system", key: "event.turnStarted", params: { side, turnNumber: 2 } }) as const;

  it("is told once in the chat, before the turn that starts, and keeps my place in the questions", async () => {
    const { user, server } = await openRoom(PLAYING, MY_TURN, { game: { messages } });
    await user.click(topic("Clothes"));
    const next = timeOver(MY_TURN);
    await server.showRoom(PLAYING, next, { messages: [...messages, turn("rival")] });
    // The friend moves a card.
    const moved = play(next, ["rival", { type: "setCard", position: 0, down: true }]);
    await server.showRoom(PLAYING, moved, { messages: [...messages, turn("rival")] });
    expect(log()).toHaveTextContent(/One.*Your time is over\.Koala's turn starts\./);
    expect(within(log()).getAllByText("Your time is over.")).toHaveLength(1);
    const back = play(moved, ["rival", { type: "endTurn" }]);
    await server.showRoom(PLAYING, back, { messages: [...messages, turn("rival")] });
    expect(topic("Clothes")).toBeChecked();
  });

  it("is told of the friend too, also when they didn't answer", async () => {
    const { server } = await openRoom(PLAYING, I_ASKED, { game: { messages } });
    await server.showRoom(PLAYING, timeOver(I_ASKED), { messages });
    expect(log()).toHaveTextContent(/One.*Koala's time is over\./);
    expect(screen.getByRole("status")).toHaveTextContent("Keep your turn and ask a different question.");
  });

  it("isn't told when a step ends without missing anything, or after a reload", async () => {
    const answered = play(I_ASKED, ["rival", { type: "answerReady", answer: "no" }]);
    const { server } = await openRoom(PLAYING, answered);
    await server.showRoom(PLAYING, timeOver(answered));
    expect(screen.queryByText(/time is over/)).toBeNull();
    await server.showRoom({ ...PLAYING, gameId: "game-2" }, timeOver(MY_TURN));
    expect(screen.queryByText(/time is over/)).toBeNull();
  });

  it("only offers the win after two of the friend in a row", async () => {
    const once = timeOver(THEIR_TURN);
    const again = play(once, ["player", { type: "endTurn" }]);
    const { server } = await openRoom(PLAYING, again);
    await server.showRoom(PLAYING, timeOver({ ...again, deadline: 60_000 }));
    expect(screen.getByText("Koala isn't playing. You can claim the win.")).toHaveAttribute("aria-live", "polite");
    expect(button("Claim the win")).toBeVisible();
    expect(screen.queryByText("Koala's time is over.")).toBeNull();
  });

  it.each([false, true])("says that the friend can win after two of mine in a row, until I act (small screen: %s)", async (small) => {
    const warning = () => screen.queryByText("You didn't play in time. Koala can claim the win now.");
    const back = play(timeOver(MY_TURN), ["rival", { type: "endTurn" }]);
    const { server } = await openRoom(PLAYING, back, { small });
    expect(warning()).toBeNull();
    const twice = timeOver(back);
    await server.showRoom(PLAYING, twice);
    expect(warning()).toBeVisible();
    expect(warning()).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("button", { name: "Claim the win" })).toBeNull();
    // Who is away can't claim it.
    await server.showRoom({ ...PLAYING, rival: { ...ANA, connected: false } }, play(twice, ["rival", { type: "disconnect" }]));
    expect(warning()).toBeNull();
    const mine = play(twice, ["rival", { type: "endTurn" }], ["player", { type: "setCard", position: 0, down: true }]);
    await server.showRoom(PLAYING, mine);
    expect(warning()).toBeVisible();
    await server.showRoom(PLAYING, play(mine, ["player", { type: "askReady", question: "ageGroup:elder" }]));
    expect(warning()).toBeNull();
  });

  it("is heard on a small screen while the chat is closed, and not again after reading it there", async () => {
    const spoken = () => screen.queryAllByText("Your time is over.").filter((element) => !element.closest("[role=log], [aria-hidden]"));
    const { user, server } = await openRoom(PLAYING, MY_TURN, { small: true, game: { messages } });
    await server.showRoom(PLAYING, timeOver(MY_TURN), { messages: [...messages, turn("rival")] });
    expect(spoken()).toHaveLength(1);
    expect(spoken()[0]!.closest("[aria-live=polite]")).toHaveTextContent("Your time is over. Koala's turn starts.");
    await user.click(button("Open the chat"));
    expect(spoken()).toHaveLength(0);
    await user.click(button("Close"));
    expect(spoken()).toHaveLength(0);
  });

  describe("for the eyes, on a small screen", () => {
    /** Next to the turn. A screen reader hears it from another place. */
    const seen = () =>
      screen.queryAllByText(/time is over/).find((one) => one.ariaHidden === "true" && !one.closest("[inert]"));
    async function openLate(state = MY_TURN) {
      const app = await openRoom(PLAYING, state, { small: true });
      await app.server.showRoom(PLAYING, timeOver(state));
      return app;
    }

    it("takes the place of the step for some seconds", async () => {
      const { server } = await openLate();
      expect(seen()).toHaveTextContent("Your time is over.");
      expect(seen()!.closest("[role=status]")).toHaveTextContent("Koala's turn");
      const step = () => screen.getAllByText("Koala is choosing what to do.").find((one) => !one.closest("[inert]"));
      expect(step()).toHaveClass("sr-only");
      // The friend moves a card, and the time doesn't start again.
      wait(5_000);
      await server.showRoom(PLAYING, play(timeOver(MY_TURN), ["rival", { type: "setCard", position: 0, down: true }]));
      expect(seen()).toBeDefined();
      wait(4_000);
      expect(seen()).toBeUndefined();
      expect(step()).not.toHaveClass("sr-only");
    });

    it("is also shown when it is the time of the friend", async () => {
      await openLate(I_ASKED);
      expect(seen()).toHaveTextContent("Koala's time is over.");
    });

    it("goes away with the next action", async () => {
      const { user } = await openLate(THEIR_TURN);
      expect(seen()).toBeDefined();
      await user.click(button("End turn"));
      expect(seen()).toBeUndefined();
    });

    it("isn't shown again after opening the chat", async () => {
      const { user } = await openLate();
      await user.click(button("Open the chat"));
      expect(seen()).toBeUndefined();
      await user.click(button("Close"));
      expect(seen()).toBeUndefined();
    });

    it("isn't needed next to the open chat of a large screen", async () => {
      const { server } = await openRoom(PLAYING, MY_TURN);
      await server.showRoom(PLAYING, timeOver(MY_TURN));
      expect(seen()).toBeUndefined();
    });
  });

  describe("with a dialog open", () => {
    const MOVED_ON = "The game has already moved on.";
    const THEY_ASK = play(timeOver(MY_TURN), ["rival", { type: "askReady", question: "hairPresent:no" }]);
    const dialog = () => screen.queryByRole("dialog");

    it.each([false, true])("closes a guess and says why, until I can act again (small screen: %s)", async (small) => {
      const { user, server } = await openRoom(PLAYING, MY_TURN, { small });
      const why = () => (small ? document.getElementById(NOTICE_ID)! : screen.getByRole("alert"));
      await user.click(button("Make a guess"));
      await user.click(screen.getByRole("radio", { name: new RegExp(`^${others[0]!.name}`) }));
      await server.showRoom(PLAYING, timeOver(MY_TURN));
      expect(dialog()).toBeNull();
      expect(why()).toHaveTextContent(MOVED_ON);
      expect(server.actions()).toEqual([]);
      await server.showRoom(PLAYING, THEY_ASK);
      expect(why()).toBeEmptyDOMElement();
      // Not even if I miss that one too.
      await server.showRoom(PLAYING, timeOver(THEY_ASK));
      expect(why()).toBeEmptyDOMElement();
    });

    it("leaves a guess open if it is still my turn", async () => {
      const { user, server } = await openRoom(PLAYING, MY_TURN);
      await user.click(button("Make a guess"));
      await server.showRoom(PLAYING, play(MY_TURN, ["rival", { type: "setCard", position: 0, down: true }]));
      expect(dialog()).toBeVisible();
      expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    });

    it.each(["Give up", "Leave and report"])("leaves the others open: %s", async (name) => {
      const { user, server } = await openRoom(PLAYING, MY_TURN);
      await user.click(button(name));
      await server.showRoom(PLAYING, timeOver(MY_TURN));
      expect(dialog()).toBeVisible();
    });
  });

  it("refuses what arrives too late, and offers the questions again in the next turn", async () => {
    const { user, server } = await openRoom(PLAYING, MY_TURN);
    await user.click(button("Does your character have brown hair?"));
    await server.reply({ ok: false, error: { code: "rejected", rejection: { code: "not_your_turn" } } });
    expect(screen.getByRole("alert")).toHaveTextContent("The game has already moved on.");
    // The refusal can come before the game.
    const next = timeOver(MY_TURN);
    await server.showRoom(PLAYING, next);
    expect(screen.getByRole("alert")).toHaveTextContent("The game has already moved on.");
    await server.showRoom(PLAYING, play(next, ["rival", { type: "endTurn" }]));
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(isBlocked(button("Does your character have brown hair?"))).toBe(false);
  });
});
