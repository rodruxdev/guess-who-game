// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Character } from "@whox-that/core/characters";
import type { Rival, RivalContext } from "@whox-that/core/rival";
import { CAST, createSeededRandom, drawAvatar } from "@whox-that/core/rival/testing";
import type { GameSession, SessionSnapshot } from "./index";
import {
  act,
  adapterFor,
  instantRival,
  MemoryStorage,
  newSession,
  playFullGame,
  settled,
  startedSession,
} from "./testing";

const DAY = 24 * 60 * 60 * 1_000;
const MINE = CAST[0]!.id;

/** The hidden character, read from the save: nothing public may tell. */
function hiddenIn(storage: MemoryStorage): string {
  const [text = ""] = storage.items.values();
  const save = JSON.parse(text) as { game: { sides: { rival: { secret: string } } } };
  return save.game.sides.rival.secret;
}

/** Scripted, except for the methods a test replaces. */
const rivalWith = (changes: Partial<Rival>): Rival => ({ ...instantRival(), ...changes });

const texts = ({ messages }: SessionSnapshot) =>
  messages.map((message) => ("text" in message ? message.text : message.key));

let logs: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level),
  );
});
afterEach(() => {
  for (const log of logs) expect(log).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("starting", () => {
  it("draws 24 characters and waits for the player to choose", async () => {
    const session = newSession();
    expect(session.getSnapshot()).toMatchObject({ status: "idle", view: null, canResume: false });
    const starting = session.start();
    expect(session.getSnapshot().status).toBe("loading");
    await starting;
    const { status, characters, view } = session.getSnapshot();
    expect(status).toBe("playing");
    expect(new Set(characters.map(({ id }) => id)).size).toBe(24);
    expect(view).toMatchObject({ side: "player", mode: "ai", phase: "choosing" });
    expect(view?.other).toMatchObject({ hasChosen: true, secret: null });
  });

  it("gives React a stable snapshot and new ones on change only", async () => {
    const session = await startedSession("player");
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    const before = session.getSnapshot();
    expect(session.getSnapshot()).toBe(before);
    expect(session.act({ type: "accept" })).toEqual({
      ok: false,
      rejection: { code: "wrong_phase" },
    });
    expect(session.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    session.act({ type: "setCard", position: 3, down: true });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(session.getSnapshot()).not.toBe(before);
    unsubscribe();
    session.act({ type: "setCard", position: 3, down: false });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("draws the next cards ahead, with pictures, and starts the game with them", async () => {
    const pictureUrl = "https://pictures.test/a.png";
    const resolvePictures = vi.fn((drawn: readonly Character[]) =>
      Promise.resolve({ characters: drawn.map((card) => ({ ...card, pictureUrl })), failures: [] }),
    );
    const session = newSession({ adapter: adapterFor(CAST, { resolvePictures }) });
    session.prepare();
    session.prepare();
    await vi.waitFor(() => expect(session.getSnapshot().characters[0]?.pictureUrl).toBe(pictureUrl));
    const ahead = session.getSnapshot();
    expect(ahead).toMatchObject({ status: "idle", view: null });
    expect(ahead.characters).toHaveLength(24);
    expect(ahead.characters.every((card) => card.pictureUrl === pictureUrl)).toBe(true);

    await session.start();
    expect(session.getSnapshot().characters).toEqual(ahead.characters);
    expect(resolvePictures).toHaveBeenCalledTimes(1);

    session.leave();
    await vi.waitFor(() => expect(session.getSnapshot().characters).toHaveLength(24));
    expect(resolvePictures).toHaveBeenCalledTimes(2);
  });

  it("still offers a retry when the cards couldn't be drawn ahead", async () => {
    const adapter = adapterFor(CAST);
    const loadSet = vi.spyOn(adapter, "loadSet").mockRejectedValue(new Error("offline"));
    const session = newSession({ adapter });
    session.prepare();
    await vi.waitFor(() => expect(loadSet).toHaveBeenCalled());
    expect(session.getSnapshot()).toMatchObject({ status: "idle", error: null });
    await session.start();
    expect(session.getSnapshot().error).toMatchObject({ code: "load_failed" });
    loadSet.mockRestore();
    session.retry();
    await settled(session);
    expect(session.getSnapshot()).toMatchObject({ status: "playing", error: null });
  });

  it("adds the pictures when they arrive and plays without them if they fail", async () => {
    const pictureUrl = "https://pictures.test/a.png";
    const adapter = adapterFor(CAST, {
      resolvePictures: (drawn) =>
        Promise.resolve({ characters: drawn.map((card) => ({ ...card, pictureUrl })), failures: [] }),
    });
    const session = await startedSession("player", { adapter });
    expect(session.getSnapshot().characters.every((card) => card.pictureUrl === pictureUrl)).toBe(true);
    const failing = adapterFor(CAST, { resolvePictures: () => Promise.reject(new Error("offline")) });
    const plain = await startedSession("player", { adapter: failing });
    expect(plain.getSnapshot()).toMatchObject({ status: "playing", error: null });
  });

  it("asks again only for the missing pictures when a game is resumed", async () => {
    const storage = new MemoryStorage();
    const [without] = CAST;
    const pictureUrl = "https://pictures.test/a.png";
    const resolvePictures = vi.fn((drawn: readonly Character[]) =>
      Promise.resolve({
        characters: drawn.map((card) => (card.id === without!.id ? card : { ...card, pictureUrl })),
        failures: [],
      }),
    );
    const adapter = adapterFor(CAST, { resolvePictures });
    await startedSession("player", { adapter, storage });
    resolvePictures.mockClear();

    const session = newSession({ adapter, storage });
    session.resume();
    await settled(session);

    expect(resolvePictures.mock.calls.map(([cards]) => cards.map(({ id }) => id))).toEqual([[without!.id]]);
    const { characters } = session.getSnapshot();
    expect(characters.map((card) => card.pictureUrl)).toEqual(
      characters.map(({ id }) => (id === without!.id ? null : pictureUrl)),
    );
  });

  it("can retry when the characters fail to load", async () => {
    const loadSet = vi.fn(() => adapterFor().loadSet()).mockRejectedValueOnce(new Error("no file"));
    const session = newSession({ adapter: adapterFor(CAST, { loadSet }) });
    await session.start();
    expect(session.getSnapshot().error).toEqual({ code: "load_failed", canRetry: true });
    session.retry();
    expect(await settled(session)).toMatchObject({ status: "playing", error: null });
  });
});

describe("chatting", () => {
  it("shows the question at once, then the rival's answer, with stable ids", async () => {
    const session = await startedSession("player");
    session.act({ type: "ask", text: "Is it female?" });
    const waiting = session.getSnapshot();
    expect(waiting).toMatchObject({ rivalTyping: true, view: { phase: "answering", toAct: "rival" } });
    expect(waiting.messages.at(-1)).toMatchObject({ role: "player", text: "Is it female?", status: "sent" });
    const after = await settled(session);
    expect(after).toMatchObject({ rivalTyping: false, view: { phase: "reviewing" } });
    expect(after.messages.at(-1)).toMatchObject({ role: "rival", text: expect.any(String) as string });
    expect(after.messages.slice(0, waiting.messages.length)).toEqual(waiting.messages);
    expect(new Set(after.messages.map(({ id }) => id)).size).toBe(after.messages.length);
  });

  it("sends system events as keys and parameters", async () => {
    const session = await startedSession("player");
    expect(session.getSnapshot().messages).toEqual([
      { id: "m1", role: "system", key: "event.turnStarted", params: { side: "player", turnNumber: 1 } },
    ]);
    const { messages, view } = await act(session, { type: "guess", character: MINE });
    expect(messages[1]).toEqual({
      id: "m2",
      role: "system",
      key: "event.guessed",
      params: { side: "player", character: "Mira Vale", correct: view?.phase === "ended" },
    });
  });

  it("returns the rules' rejection when a question names a character", async () => {
    const session = await startedSession("player");
    expect(session.act({ type: "ask", text: "Is it Mira?" })).toEqual({
      ok: false,
      rejection: { code: "guess_needs_confirmation", characters: [MINE] },
    });
    expect(session.getSnapshot().messages).toHaveLength(1);
  });

  it("answers an invalid message with a fixed reply and passes the turn at the third", async () => {
    const session = await startedSession("player");
    const ask = { type: "ask", text: "What's the name?" } as const;
    const first = await act(session, ask);
    expect(first.view).toMatchObject({ phase: "asking", turn: "player", invalidCount: 1, history: [] });
    expect(first.messages.at(-2)).toMatchObject({ role: "player", status: "invalid" });
    expect(first.messages.at(-1)).toMatchObject({ role: "rival", key: "chat.invalidMessage" });
    await act(session, ask);
    expect((await act(session, ask)).view?.turn).toBe("rival");
  });

  it("lets the rival ask for a clearer question", async () => {
    const session = await startedSession("player");
    const { view, messages } = await act(session, { type: "ask", text: "Is it green?" });
    expect(view).toMatchObject({ phase: "asking", turn: "player", invalidCount: 0 });
    expect(messages.at(-1)).toMatchObject({ role: "rival" });
  });

  it("reads a typed I don't know as one, so the rival asks again", async () => {
    const session = await startedSession("rival");
    const { view } = await act(session, { type: "answer", text: "I don't know" });
    expect(view).toMatchObject({ phase: "answering", turn: "rival", own: { unknownCount: 1 } });
    expect(view?.history[0]).toMatchObject({ outcome: "unknown", answers: [] });
  });

  it("lets the player ask for a clearer question and move cards while the rival thinks", async () => {
    const session = await startedSession("rival");
    session.act({ type: "askToClarify" });
    expect(session.getSnapshot().rivalTyping).toBe(true);
    expect(session.act({ type: "setCard", position: 0, down: true }).ok).toBe(true);
    const { view } = await settled(session);
    expect(view).toMatchObject({ phase: "answering", own: { upCount: 23 } });
    expect(view?.history.map((entry) => "outcome" in entry && entry.outcome)).toEqual(["unclear", "open"]);
  });
});

describe("a rival that fails", () => {
  it("keeps the question and answers it on retry", async () => {
    const scripted = instantRival();
    const answer = vi.fn((context: RivalContext) => scripted.answer(context)).mockRejectedValueOnce(new Error("503"));
    const session = await startedSession("player", { rival: rivalWith({ answer }) });
    const failed = await act(session, { type: "ask", text: "Is it female?" });
    expect(failed).toMatchObject({
      status: "playing",
      rivalTyping: false,
      error: { code: "rival_unavailable", canRetry: true },
    });
    session.retry();
    const after = await settled(session);
    expect(after).toMatchObject({ error: null, view: { phase: "reviewing", messageCount: 2 } });
    expect(texts(after).filter((text) => text === "Is it female?")).toHaveLength(1);
  });

  it("never lets a reply through that names the hidden character", async () => {
    const storage = new MemoryStorage();
    const name = () => CAST.find(({ id }) => id === hiddenIn(storage))!.name;
    for (const type of ["answer", "dontKnow", "askToClarify"]) {
      const answer = () => Promise.resolve({ type, text: `It's ${name()}!` });
      const session = await startedSession("player", { storage, rival: rivalWith({ answer }) });
      const after = await act(session, { type: "ask", text: "Is it female?" });
      expect(after.error?.code).toBe("rival_unavailable");
      expect(JSON.stringify(after.messages)).not.toContain(name());
    }
  });

  it("gives the rival its own view only", async () => {
    const playTurn = vi.fn((context: RivalContext) => instantRival().playTurn(context));
    await startedSession("rival", { rival: rivalWith({ playTurn }) });
    const context = playTurn.mock.calls[0]![0];
    expect(Object.keys(context).sort()).toEqual(["characters", "language", "signal", "view"]);
    expect(context.view).toMatchObject({ side: "rival", other: { secret: null } });
  });
});

describe("leaving, saving and coming back", () => {
  const played = async (storage: MemoryStorage) => {
    const session = await startedSession("player", { storage });
    await act(session, { type: "ask", text: "Is it female?" });
    await act(session, { type: "setCard", position: 5, down: true });
    return session;
  };

  it("restores the same board and chat", async () => {
    const storage = new MemoryStorage();
    const { view, messages, characters } = (await played(storage)).getSnapshot();
    const session = newSession({ storage, now: () => 1_000 + DAY });
    expect(session.getSnapshot()).toMatchObject({ status: "idle", canResume: true });
    expect(session.resume()).toBe(true);
    expect(session.getSnapshot()).toMatchObject({ status: "playing", view, messages, characters });
  });

  it("saves with the name of the game", async () => {
    const storage = new MemoryStorage();
    await played(storage);
    expect([...storage.items.keys()]).toEqual(["whox-that.unfinished-game"]);
  });

  it("stops the rival on leaving and continues the pending answer on return", async () => {
    const storage = new MemoryStorage();
    const signals: AbortSignal[] = [];
    const answer: Rival["answer"] = ({ signal }) => {
      signals.push(signal);
      return new Promise(() => {});
    };
    const session = await startedSession("player", { storage, rival: rivalWith({ answer }) });
    session.act({ type: "ask", text: "Is it female?" });
    session.leave();
    expect(signals.map(({ aborted }) => aborted)).toEqual([true]);
    expect(session.getSnapshot()).toMatchObject({ status: "idle", view: null, canResume: true });

    const back = newSession({ storage });
    back.resume();
    expect(back.getSnapshot().rivalTyping).toBe(true);
    const { view, messages } = await settled(back);
    expect(view).toMatchObject({ phase: "reviewing", messageCount: 2 });
    expect(messages.filter(({ role }) => role === "player")).toHaveLength(1);
  });

  it("counts a game left for more than 24 hours as a loss", async () => {
    const storage = new MemoryStorage();
    await played(storage);
    const session = newSession({ storage, now: () => 1_001 + DAY });
    expect(session.resume()).toBe(true);
    expect(await settled(session)).toMatchObject({
      status: "ended",
      summary: { result: { winner: "rival", reason: "abandoned" } },
    });
    expect(storage.items.size).toBe(0);
  });

  it.each<[string, (save: string) => string]>([
    ["text that isn't JSON", () => "{oops"],
    ["another version", (save) => save.replace('"version":1', '"version":99')],
    ["a missing part", (save) => save.replace('"sides"', '"sidez"')],
    ["an impossible phase", (save) => save.replace(/"phase":"\w+"/, '"phase":"lowering"')],
    ["a finished game", (save) => save.replace(/"phase":"\w+"/, '"phase":"ended"')],
  ])("drops %s", async (_, damage) => {
    const storage = new MemoryStorage();
    await played(storage);
    for (const [key, value] of storage.items) storage.items.set(key, damage(value));
    const session = newSession({ storage });
    expect(session.getSnapshot().canResume).toBe(false);
    expect(session.resume()).toBe(false);
    expect(storage.items.size).toBe(0);
    await session.start();
    expect(session.getSnapshot().status).toBe("playing");
  });

  it("plays on when the browser refuses to store", async () => {
    const refuse = () => {
      throw new Error("denied");
    };
    const storage = { getItem: refuse, setItem: refuse, removeItem: refuse };
    const session = await startedSession("player", { storage });
    expect(await act(session, { type: "ask", text: "Is it female?" })).toMatchObject({ error: null });
  });
});

describe("the end", () => {
  async function wrongAnswers(): Promise<GameSession> {
    const session = await startedSession("rival", {
      rival: rivalWith({ playTurn: (context) =>
        context.view.phase === "asking"
          ? Promise.resolve({ type: "ask", text: "Is your character bald?" })
          : instantRival().playTurn(context) }),
    });
    // Mira has hair.
    await act(session, { type: "answer", text: "Yes" });
    return session;
  }

  it("marks the answers that didn't match only once the game is over", async () => {
    const session = await wrongAnswers();
    expect(session.getSnapshot().summary).toBeNull();
    expect(JSON.stringify(session.getSnapshot())).not.toMatch(/mismatch|notMatching/i);
    for (const { id } of CAST) {
      if (session.getSnapshot().status === "ended") break;
      await playUntilMyTurn(session);
      if (session.getSnapshot().status !== "ended") await act(session, { type: "guess", character: id });
    }
    const { summary, status } = await settled(session);
    expect(status).toBe("ended");
    expect(summary?.secrets.player).toBe(MINE);
    const marked = session.getSnapshot().summary?.history.filter(
      (entry) => entry.type === "question" && entry.markedAsNotMatching,
    );
    expect(marked?.[0]).toMatchObject({ id: 1, side: "rival" });
  });

  async function playUntilMyTurn(session: GameSession) {
    for (;;) {
      const { view, status } = session.getSnapshot();
      if (status === "ended" || view?.toAct !== "player" || view.phase !== "answering") return;
      await act(session, { type: "answer", text: "No" });
    }
  }

  it("offers a rematch where the other side starts", async () => {
    const session = await startedSession("player");
    await expect(session.rematch()).rejects.toThrow("still being played");
    const before = session.getSnapshot();
    await playFullGame(session, createSeededRandom(5));
    await session.rematch();
    const after = session.getSnapshot();
    expect(after).toMatchObject({ status: "playing", summary: null, messages: [], error: null });
    expect(after.view).toMatchObject({ phase: "choosing", firstTurn: "rival", history: [] });
    expect(before.view?.firstTurn).toBe("player");
  });
});

describe("full games against a simulated player", () => {
  it("finishes 200 seeded games, hides the character until the end and stays beatable", async ({ annotate }) => {
    const wins = { player: 0, rival: 0, draw: 0 };
    const reasons: Record<string, number> = {};
    let messageTotal = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const random = createSeededRandom(seed);
      const storage = new MemoryStorage();
      const session = newSession({
        adapter: adapterFor(await drawAvatar(random)),
        rival: instantRival(seed + 1_000),
        random,
        storage,
      });
      await session.start();
      const hidden = hiddenIn(storage);
      const { name } = session.getSnapshot().characters.find(({ id }) => id === hidden)!;
      const unsubscribe = session.subscribe(() => {
        const { view, messages, error, summary, status } = session.getSnapshot();
        if (status === "ended" || !view) return;
        expect(summary).toBeNull();
        expect(view.other.secret).toBeNull();
        // Every place where the player's own cards and choices aren't public already.
        const rest = JSON.stringify({
          ...view,
          own: null,
          history: view.history.filter((entry) => entry.type === "question"),
          error,
          chat: messages.filter((message) => !("key" in message && message.key === "event.guessed")),
        });
        expect(rest).not.toContain(hidden);
        expect(rest).not.toContain(name);
      });
      const { summary } = await playFullGame(session, random);
      unsubscribe();
      wins[summary?.result.winner ?? "draw"] += 1;
      const reason = summary!.result.reason;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      messageTotal += session.getSnapshot().view!.messageCount;
      expect(storage.items.size).toBe(0);
    }
    expect(wins.player + wins.rival + wins.draw).toBe(200);
    await annotate(JSON.stringify({ wins, reasons, averageMessages: messageTotal / 200 }));
    // "One level that a normal player can beat": neither a pushover nor a wall.
    expect(wins.rival).toBeGreaterThan(60);
    expect(wins.rival).toBeLessThan(110);
  }, 120_000);

  it("shows the same before the first question whatever the rival holds", async () => {
    const snapshots = new Set<string>();
    const held = new Set<string>();
    // The last draws of the random source decide the hidden character.
    for (const last of [0, 0.5, 0.99]) {
      const seeded = createSeededRandom(3);
      const draws: number[] = [];
      await newSession({ random: () => (draws.push(seeded()), draws.at(-1)!) }).start();
      let used = 0;
      const storage = new MemoryStorage();
      const session = newSession({
        storage,
        random: () => (used++ === draws.length - 1 ? last : draws[used - 1]!),
      });
      await session.start();
      held.add(hiddenIn(storage));
      snapshots.add(JSON.stringify(session.getSnapshot()));
    }
    expect(held.size).toBe(3);
    expect(snapshots.size).toBe(1);
  });
});
