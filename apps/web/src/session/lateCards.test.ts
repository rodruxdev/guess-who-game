// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { CharacterSetAdapter } from "@whox-that/core/characters";
import { CAST } from "@whox-that/core/rival/testing";
import type { GameSession } from "./index";
import { adapterFor, MemoryStorage, newSession } from "./testing";

/** Lets everything that already arrived reach the session. */
const arrived = () => new Promise((resolve) => setTimeout(resolve));

describe("what arrives for a game that is no longer there", () => {
  it("doesn't start it, when it is the cards", async () => {
    let sendCards = () => {};
    const adapter = adapterFor(CAST, {
      loadSet: async () => {
        await new Promise<void>((resolve) => (sendCards = resolve));
        return adapterFor().loadSet();
      },
    });
    const storage = new MemoryStorage();
    const session = newSession({ adapter, storage });
    const starting = session.start();
    session.leave();
    sendCards();
    await starting;
    await arrived();
    expect(session.getSnapshot()).toMatchObject({ status: "idle", view: null, error: null });
    // They wait on the board for the next game.
    expect(session.getSnapshot().characters).toHaveLength(24);
    expect(storage.items.size).toBe(0);
  });

  it.each<[string, (session: GameSession) => unknown]>([
    ["left", (session) => session.leave()],
    // With the same 24 characters, so the pictures would fit.
    ["replaced", (session) => session.start()],
  ])("changes nothing after it was %s, when it is the pictures", async (_, end) => {
    const sendPictures: (() => void)[] = [];
    const resolvePictures = vi.fn<CharacterSetAdapter["resolvePictures"]>(async (cards) => {
      await new Promise<void>((resolve) => sendPictures.push(resolve));
      const pictureUrl = "https://pictures.test/a.png";
      return { characters: cards.map((card) => ({ ...card, pictureUrl })), failures: [] };
    });
    const session = newSession({ adapter: adapterFor(CAST, { resolvePictures }) });
    await session.start();
    await end(session);
    const before = session.getSnapshot();
    sendPictures[0]!();
    await arrived();
    expect(session.getSnapshot()).toBe(before);
  });
});
