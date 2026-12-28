// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PictureFailure } from "@whox-that/core/characters";
import type { Rival } from "@whox-that/core/rival";
import { CAST, createSeededRandom } from "@whox-that/core/rival/testing";
import type { ErrorReport, GameSessionOptions, SaveStorage } from "./index";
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

const LIMIT = 20_000;
const QUESTION = "Is it female?";
const RAW = "503 from https://rival.test?key=abc";
const PICTURE = "https://pictures.test/a.png";

let reports: ErrorReport[];
let onError: (report: ErrorReport) => void;
beforeEach(() => {
  reports = [];
  onError = (report) => reports.push(report);
});
/** Whatever failed, no report tells who is hidden, what was said or the text of an error. */
afterEach(() => {
  const told = JSON.stringify(reports).toLowerCase();
  const names = CAST.flatMap(({ id, name }) => [id, ...name.split(" ")]);
  for (const text of [...names, QUESTION, RAW, "503", "denied", "https"]) {
    expect(told).not.toContain(text.toLowerCase());
  }
  for (const report of reports) expect(Object.keys(report)).toEqual(["code"]);
});

const codes = () => reports.map(({ code }) => code);
const rivalWith = (changes: Partial<Rival>): Rival => ({ ...instantRival(), ...changes });
const hangs = () => new Promise(() => {});
const allNames = CAST.map(({ name }) => name).join(", ");

describe("a rival that never answers", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("can be asked again after 20 seconds, and its late answer is ignored", async () => {
    let answerLate: (reply: unknown) => void = () => {};
    const answer = vi
      .fn<Rival["answer"]>((context) => instantRival().answer(context))
      .mockImplementationOnce(() => new Promise((resolve) => (answerLate = resolve)));
    const session = await startedSession("player", { rival: rivalWith({ answer }), onError });
    session.act({ type: "ask", text: QUESTION });
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    expect(session.getSnapshot()).toMatchObject({ rivalTyping: true, error: null });
    await vi.advanceTimersByTimeAsync(1);
    const late = session.getSnapshot();
    expect(late).toMatchObject({
      status: "playing",
      rivalTyping: false,
      error: { code: "rival_unavailable", canRetry: true },
      view: { phase: "answering" },
    });
    answerLate({ type: "answer", text: "Yes" });
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(session.getSnapshot()).toBe(late);
    expect(codes()).toEqual(["rival_timeout"]);

    session.retry();
    expect(await settled(session)).toMatchObject({ error: null, view: { phase: "reviewing" } });
  });

  it("has a limit that can be changed", async () => {
    const rival = rivalWith({ answer: hangs });
    const session = await startedSession("player", { rival, rivalTimeLimitMs: 50 });
    session.act({ type: "ask", text: QUESTION });
    await vi.advanceTimersByTimeAsync(50);
    expect(session.getSnapshot().error?.code).toBe("rival_unavailable");
  });

  it("changes nothing after the game was left", async () => {
    const session = await startedSession("player", { rival: rivalWith({ answer: hangs }), onError });
    session.act({ type: "ask", text: QUESTION });
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    session.leave();
    expect(vi.getTimerCount()).toBe(0);
    const left = session.getSnapshot();
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(session.getSnapshot()).toBe(left);
    expect(left).toMatchObject({ status: "idle", error: null, canResume: true });
    expect(reports).toEqual([]);
  });

  it("changes nothing after the game was left at the very moment of the limit", async () => {
    const session = await startedSession("player", { rival: rivalWith({ answer: hangs }), onError });
    session.act({ type: "ask", text: QUESTION });
    vi.advanceTimersByTime(LIMIT);
    session.leave();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.getSnapshot()).toMatchObject({ status: "idle", error: null });
    expect(reports).toEqual([]);
  });

  it("changes nothing after another game took its place", async () => {
    const session = await startedSession("player", { rival: rivalWith({ answer: hangs }), onError });
    session.act({ type: "ask", text: QUESTION });
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    await session.start();
    const { view } = session.getSnapshot();
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(session.getSnapshot()).toMatchObject({ status: "playing", error: null, view });
    expect(view?.phase).toBe("choosing");
    expect(reports).toEqual([]);
  });

  it("changes nothing after the player surrendered", async () => {
    let turns = 0;
    const playTurn: Rival["playTurn"] = ({ view }) => {
      if (view.phase !== "asking") throw new Error("There is nothing to review");
      return turns++ < 5 ? Promise.resolve({ type: "ask", text: "Is your character bald?" }) : hangs();
    };
    const session = await startedSession("rival", { rival: rivalWith({ playTurn }), onError });
    for (let i = 0; i < 5; i++) {
      session.act({ type: "dontKnow" });
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(session.getSnapshot()).toMatchObject({ rivalTyping: true, view: { phase: "asking" } });
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    expect(session.act({ type: "surrender" })).toEqual({ ok: true });
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(session.getSnapshot()).toMatchObject({
      status: "ended",
      error: null,
      summary: { result: { winner: "rival", reason: "surrender" } },
    });
    expect(reports).toEqual([]);
  });
});

describe("a report", () => {
  it.each<[string, Rival["answer"], string]>([
    ["throws", () => Promise.reject(new Error(`${RAW} ${allNames}`)), "rival_threw"],
    ["sends something else", () => Promise.resolve({ type: "dance", text: allNames }), "rival_malformed"],
    ["names its character", () => Promise.resolve({ type: "answer", text: allNames }), "rival_broke_rule"],
  ])("says that the rival %s", async (_, answer, code) => {
    const session = await startedSession("player", { rival: rivalWith({ answer }), onError });
    const { error } = await act(session, { type: "ask", text: QUESTION });
    expect(error).toEqual({ code: "rival_unavailable", canRetry: true });
    expect(codes()).toEqual([code]);
  });

  it("says that the rival's turn isn't allowed", async () => {
    const playTurn = () => Promise.resolve({ type: "cards", lower: [], raise: [], guess: null });
    await startedSession("rival", { rival: rivalWith({ playTurn }), onError });
    expect(codes()).toEqual(["rival_broke_rule"]);
  });

  it("says that the last check of the answers failed", async () => {
    const findMismatches = () => Promise.reject(new Error(RAW));
    const session = await startedSession("player", { rival: rivalWith({ findMismatches }), onError });
    await playFullGame(session, createSeededRandom(5));
    await vi.waitFor(() => expect(codes()).toEqual(["rival_threw"]));
    expect(session.getSnapshot()).toMatchObject({ status: "ended", error: null });
  });

  it("says once per attempt that the cards didn't load", async () => {
    const adapter = adapterFor(CAST, { loadSet: () => Promise.reject(new Error(RAW)) });
    const session = newSession({ adapter, onError });
    session.prepare();
    // Uses the same attempt.
    await session.start();
    expect(session.getSnapshot().error).toEqual({ code: "load_failed", canRetry: true });
    expect(codes()).toEqual(["cards_not_loaded"]);
    session.retry();
    await vi.waitFor(() => expect(codes()).toEqual(["cards_not_loaded", "cards_not_loaded"]));
  });

  it("says that the loaded cards can't be used", async () => {
    const nameless = CAST.map((card) => ({ ...card, name: "-" }));
    const session = newSession({ adapter: adapterFor(nameless), onError });
    await session.start();
    expect(session.getSnapshot().error).toEqual({ code: "load_failed", canRetry: true });
    expect(codes()).toEqual(["cards_not_loaded"]);
  });

  const failures: PictureFailure[] = [{ characterId: CAST[0]!.id, reason: "request-failed" }];
  const PICTURES_FAIL: [string, GameSessionOptions["adapter"]["resolvePictures"]][] = [
    ["none", () => Promise.reject(new Error(RAW))],
    ["not all", (drawn) => Promise.resolve({ characters: [...drawn], failures })],
  ];

  it.each(PICTURES_FAIL)("says when %s of the pictures arrived", async (_, resolvePictures) => {
    const storage = new MemoryStorage();
    const adapter = adapterFor(CAST, { resolvePictures });
    const session = newSession({ adapter, storage, onError });
    await session.start();
    await vi.waitFor(() => expect(codes()).toEqual(["pictures_not_loaded"]));
    expect(session.getSnapshot()).toMatchObject({ status: "playing", error: null });

    newSession({ adapter, storage, onError }).resume();
    await vi.waitFor(() => expect(codes()).toEqual(["pictures_not_loaded", "pictures_not_loaded"]));
  });

  it("says that a save can't be used", async () => {
    const storage = new MemoryStorage();
    await startedSession("player", { storage });
    for (const [key, value] of storage.items) storage.items.set(key, value.slice(1));
    const session = newSession({ storage, onError });
    expect(session.getSnapshot().canResume).toBe(false);
    expect(codes()).toEqual(["save_not_read"]);
  });

  it("says that a save holds a message that doesn't fit the game", async () => {
    const storage = new MemoryStorage();
    await startedSession("player", { storage });
    const pending = `"pending":{"type":"answer","text":"${QUESTION}"}`;
    for (const [key, value] of storage.items) {
      storage.items.set(key, value.replace('"pending":null', pending));
    }
    const session = newSession({ storage, onError });
    expect(session.resume()).toBe(false);
    expect(codes()).toEqual(["save_not_read"]);
    expect(storage.items.size).toBe(0);
  });

  it("says once that the browser refuses to read or write", async () => {
    const refuse = () => {
      throw new Error("denied");
    };
    const storage: SaveStorage = { getItem: refuse, setItem: refuse, removeItem: refuse };
    const session = await startedSession("player", { storage, onError, random: createSeededRandom(1) });
    for (let i = 0; i < 3; i++) session.act({ type: "setCard", position: i, down: true });
    session.leave();
    expect(codes()).toEqual(["save_not_read", "save_not_written"]);
  });

  it("is never made while everything works", async () => {
    const storage = new MemoryStorage();
    const adapter = adapterFor(CAST, {
      resolvePictures: (drawn) =>
        Promise.resolve({ characters: drawn.map((card) => ({ ...card, pictureUrl: PICTURE })), failures: [] }),
    });
    const session = await startedSession("player", { adapter, storage, onError });
    session.leave();
    session.resume();
    await playFullGame(session, createSeededRandom(5));
    await session.rematch();
    expect(session.getSnapshot().status).toBe("playing");
    expect(reports).toEqual([]);
  });

  it("can't break the game when the reporter itself fails", async () => {
    const answer = vi
      .fn<Rival["answer"]>((context) => instantRival().answer(context))
      .mockRejectedValueOnce(new Error(RAW));
    const refuse = () => {
      throw new Error("denied");
    };
    const failing = vi.fn(() => {
      throw new Error("The reporter is down");
    });
    const session = await startedSession("player", {
      rival: rivalWith({ answer }),
      storage: { getItem: refuse, setItem: refuse, removeItem: refuse },
      adapter: adapterFor(CAST, { resolvePictures: () => Promise.reject(new Error(RAW)) }),
      onError: failing,
    });
    expect((await act(session, { type: "ask", text: QUESTION })).error?.code).toBe("rival_unavailable");
    session.retry();
    expect(await settled(session)).toMatchObject({ error: null, view: { phase: "reviewing" } });
    expect(failing).toHaveBeenCalled();
  });
});
