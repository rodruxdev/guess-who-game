// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { MAX_MESSAGE_LENGTH, type PlayerAction } from "@whox-that/core/game";
import { act, MemoryStorage, startedSession } from "./testing";

describe("an action the session can't use", () => {
  it.each<[string, unknown, string]>([
    ["nothing", undefined, "malformed_action"],
    ["a question without text", { type: "ask" }, "malformed_action"],
    ["a text over the limit", { type: "ask", text: "a".repeat(MAX_MESSAGE_LENGTH + 1) }, "message_too_long"],
    ["leaving for good", { type: "abandon" }, "unknown_action"],
    ["an invalid message", { type: "invalidMessage" }, "unknown_action"],
    ["a clock", { type: "tick" }, "unknown_action"],
    ["a lost connection", { type: "disconnect" }, "unknown_action"],
    ["a new connection", { type: "reconnect" }, "unknown_action"],
  ])("such as %s is rejected without changing or saving anything", async (_, value, code) => {
    const storage = new MemoryStorage();
    const session = await startedSession("player", { storage });
    const before = session.getSnapshot();
    const saved = [...storage.items];
    const listener = vi.fn();
    session.subscribe(listener);
    expect(session.act(value as PlayerAction)).toEqual({ ok: false, rejection: { code } });
    expect(session.getSnapshot()).toBe(before);
    expect([...storage.items]).toEqual(saved);
    expect(listener).not.toHaveBeenCalled();
  });

  it("doesn't stop the longest text from being asked", async () => {
    const session = await startedSession("player");
    const text = "Is it female?".padEnd(MAX_MESSAGE_LENGTH, "?");
    const { view, messages } = await act(session, { type: "ask", text });
    expect(view?.history).toMatchObject([{ text }]);
    expect(messages[1]).toMatchObject({ role: "player", text, status: "sent" });
  });
});
