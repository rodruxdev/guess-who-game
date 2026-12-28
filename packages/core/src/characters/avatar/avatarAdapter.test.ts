import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Character } from "../character";
import { drawCharacters } from "../drawCharacters";
import { createSeededRandom } from "../testing/seededRandom";
import { createAvatarAdapter } from "./avatarAdapter";
import poolFile from "./pool.json";
import { avatarPoolSchema } from "./poolSchema";

const ENDPOINT = "https://last-airbender-api.fly.dev/api/v1/characters/";
const LIMIT = 10_000;
type Fetch = (url: string, options: { signal: AbortSignal }) => Promise<Response>;
const get = vi.fn<Fetch>();

const PICTURE =
  "https://vignette.wikia.nocookie.net/avatar/images/a/ab/Any.png/revision/latest?cb=1";
const send = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
  );
const reply = (url: string, changes: object = {}, status = 200) =>
  send(
    {
      _id: url.replace(ENDPOINT, ""),
      name: "<b>raw name</b>",
      photoUrl: PICTURE,
      ...changes,
    },
    status
  );
/** Like the real one: only its signal can end it. */
const hang: Fetch = (_url, { signal }) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Aborted")));
  });
const urls = () => get.mock.calls.map(([url]) => url);

const adapter = createAvatarAdapter();
let cards: Character[];

beforeEach(async () => {
  vi.stubGlobal("fetch", get);
  get.mockReset();
  get.mockImplementation((url) => reply(url));
  cards = (await adapter.loadSet()).characters.slice(0, 3);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Avatar pool", () => {
  it("holds 60 to 80 characters with different ids and names", () => {
    const pool = avatarPoolSchema.parse(poolFile);
    expect(pool.length).toBeGreaterThanOrEqual(60);
    expect(pool.length).toBeLessThanOrEqual(80);
    expect(new Set(pool.map(({ id }) => id)).size).toBe(pool.length);
    expect(new Set(pool.map(({ name }) => name)).size).toBe(pool.length);
  });

  it.each([
    ["marked as reviewed with attributes left to review", true, ["kind"]],
    ["marked for review without saying what to review", false, []],
    ["naming an attribute that does not exist", false, ["shoeSize"]],
  ])("rejects an entry %s", (_case, reviewed, toReview) => {
    const entry = { ...poolFile[0], reviewed, toReview };
    expect(avatarPoolSchema.safeParse([entry]).success).toBe(false);
  });

  it("loads offline, without pictures or review notes", async () => {
    const set = await adapter.loadSet();
    expect(get).not.toHaveBeenCalled();
    expect(set.id).toBe("avatar-the-last-airbender");
    expect(set.characters).toHaveLength(poolFile.length);
    for (const character of set.characters) {
      expect(Object.keys(character).sort()).toEqual([
        "attributes",
        "id",
        "name",
        "pictureUrl",
      ]);
      expect(character.pictureUrl).toBeNull();
    }
  });

  it("gives useful questions in every draw of 24", async () => {
    const { characters } = await adapter.loadSet();
    for (let seed = 0; seed < 20; seed++) {
      const drawn = drawCharacters(characters, 24, createSeededRandom(seed));
      expect(new Set(drawn.map(({ id }) => id)).size).toBe(24);
      const women = drawn.filter(
        ({ attributes }) => attributes.gender === "female"
      ).length;
      expect(women).toBeGreaterThanOrEqual(1);
      expect(women).toBeLessThan(24);
    }
  });
});

describe("Avatar pictures", () => {
  it("adds only the picture from the project's endpoint", async () => {
    const result = await adapter.resolvePictures(cards);

    expect(urls()).toEqual(cards.map(({ id }) => `${ENDPOINT}${id}`));
    expect(result).toEqual({
      characters: cards.map((card) => ({ ...card, pictureUrl: PICTURE })),
      failures: [],
    });
  });

  it("keeps the other characters when one request fails", async () => {
    get.mockImplementation((url) =>
      url.endsWith(cards[1]!.id)
        ? Promise.reject(new Error("raw server text"))
        : reply(url)
    );

    const result = await adapter.resolvePictures(cards);

    expect(result.characters.map(({ pictureUrl }) => pictureUrl)).toEqual([
      PICTURE,
      null,
      PICTURE,
    ]);
    expect(result.failures).toEqual([
      { characterId: cards[1]!.id, reason: "request-failed" },
    ]);
  });

  it.each([
    ["an error page", "<html>down</html>"],
    ["a missing picture", { _id: "same" }],
    ["another character", { _id: "5cf5679a915ecad153ab0000", photoUrl: PICTURE }],
  ])("rejects %s", async (_case, body) => {
    const card = cards[0]!;
    get.mockImplementation(() =>
      send(
        typeof body === "object" && body._id === "same"
          ? { _id: card.id }
          : body
      )
    );

    expect(await adapter.resolvePictures([card])).toEqual({
      characters: [{ ...card, pictureUrl: null }],
      failures: [{ characterId: card.id, reason: "invalid-response" }],
    });
  });

  it.each([
    PICTURE.replace("https:", "http:"),
    "https://example.test/Any.png",
    "https://vignette.wikia.nocookie.net.example.test/Any.png",
    "https://user:pass@vignette.wikia.nocookie.net/Any.png",
    "https://vignette.wikia.nocookie.net:8443/Any.png",
    "javascript:alert(1)",
    "not a url",
  ])("does not allow the picture %s", async (photoUrl) => {
    const card = cards[0]!;
    get.mockImplementation((url) => reply(url, { photoUrl }));

    expect(await adapter.resolvePictures([card])).toEqual({
      characters: [{ ...card, pictureUrl: null }],
      failures: [{ characterId: card.id, reason: "picture-not-allowed" }],
    });
  });

  it("gets the links of a whole game with one request", async () => {
    const { characters } = await adapter.loadSet();
    const drawn = characters.slice(0, 24);
    get.mockImplementation(() =>
      send([{ broken: true }, ...characters.map(({ id }) => ({ _id: id, photoUrl: PICTURE }))])
    );

    const result = await adapter.resolvePictures(drawn);

    expect(result).toEqual({
      characters: drawn.map((card) => ({ ...card, pictureUrl: PICTURE })),
      failures: [],
    });
    expect(urls()).toEqual([`${ENDPOINT}?perPage=1000`]);
  });

  it("asks card by card for what the list doesn't have", async () => {
    const { characters } = await adapter.loadSet();
    const drawn = characters.slice(0, 24);
    get.mockImplementation((url) =>
      url.includes("?")
        ? send(drawn.slice(1).map(({ id }) => ({ _id: id, photoUrl: PICTURE })))
        : reply(url),
    );

    const result = await adapter.resolvePictures(drawn);

    expect(result.failures).toEqual([]);
    expect(urls()).toEqual([
      `${ENDPOINT}?perPage=1000`,
      `${ENDPOINT}${drawn[0]!.id}`,
    ]);
  });

  it.each([404, 500, 503])("counts an answer with status %d as a failure", async (status) => {
    const card = cards[0]!;
    get.mockImplementation((url) => reply(url, {}, status));

    expect(await adapter.resolvePictures([card])).toEqual({
      characters: [{ ...card, pictureUrl: null }],
      failures: [{ characterId: card.id, reason: "request-failed" }],
    });
  });

  it.each<[string, Fetch]>([
    ["fails", () => send([], 500)],
    ["is not a list", () => send("<html>down</html>")],
    ["takes too long", hang],
  ])("asks card by card when the list %s", async (_case, list) => {
    vi.useFakeTimers();
    const { characters } = await adapter.loadSet();
    const drawn = characters.slice(0, 24);
    get.mockImplementation((url, options) => (url.includes("?") ? list(url, options) : reply(url)));

    const pending = adapter.resolvePictures(drawn);
    await vi.advanceTimersByTimeAsync(LIMIT);

    expect(await pending).toEqual({
      characters: drawn.map((card) => ({ ...card, pictureUrl: PICTURE })),
      failures: [],
    });
    expect(urls()).toEqual([
      `${ENDPOINT}?perPage=1000`,
      ...drawn.map(({ id }) => `${ENDPOINT}${id}`),
    ]);
  });

  it("gives up on a request that never ends", async () => {
    vi.useFakeTimers();
    get.mockImplementation(hang);

    const pending = adapter.resolvePictures([cards[0]!]);
    await vi.advanceTimersByTimeAsync(10_000);

    expect((await pending).failures).toEqual([
      { characterId: cards[0]!.id, reason: "request-failed" },
    ]);
  });

  it("stops asking when the cards get no answer either, instead of waiting for all 24", async () => {
    vi.useFakeTimers();
    get.mockImplementation(hang);
    const { characters } = await adapter.loadSet();

    const pending = adapter.resolvePictures(characters.slice(0, 24));
    await vi.advanceTimersByTimeAsync(20_000);

    const { characters: resolved, failures } = await pending;
    expect(resolved.every(({ pictureUrl }) => pictureUrl === null)).toBe(true);
    expect(failures).toHaveLength(24);
    expect(new Set(failures.map(({ reason }) => reason))).toEqual(new Set(["request-failed"]));
    // The list and the first few cards.
    expect(get).toHaveBeenCalledTimes(5);
  });

  it("cancels a request that takes too long, even if its answer already started", async () => {
    vi.useFakeTimers();
    get.mockImplementation((_url, { signal }) => {
      const body = new ReadableStream({
        start: (stream) =>
          signal.addEventListener("abort", () => stream.error(new Error("Aborted"))),
      });
      return Promise.resolve(new Response(body));
    });

    const pending = adapter.resolvePictures([cards[0]!]);
    await vi.advanceTimersByTimeAsync(LIMIT - 1);
    const { signal } = get.mock.calls[0]![1];
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(signal.aborted).toBe(true);
    expect((await pending).failures).toEqual([
      { characterId: cards[0]!.id, reason: "request-failed" },
    ]);
  });

  it("doesn't cancel a request that ended, and leaves no clock behind", async () => {
    vi.useFakeTimers();
    await adapter.resolvePictures([cards[0]!]);

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(get.mock.calls[0]![1].signal.aborted).toBe(false);
  });

  it("asks for a few characters at a time", async () => {
    const { characters } = await adapter.loadSet();
    let active = 0;
    let peak = 0;
    get.mockImplementation(async (url) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return reply(url);
    });

    const result = await adapter.resolvePictures(characters.slice(0, 24));

    expect(result.failures).toEqual([]);
    expect(result.characters).toHaveLength(24);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(4);
  });
});
