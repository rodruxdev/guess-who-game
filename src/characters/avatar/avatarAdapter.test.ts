import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENDPOINT } from "../../constants";
import type { Character } from "../character";
import { drawCharacters } from "../drawCharacters";
import { createSeededRandom } from "../testing/seededRandom";
import { createAvatarAdapter } from "./avatarAdapter";
import poolFile from "./pool.json";
import { avatarPoolSchema } from "./poolSchema";

const get = vi.hoisted(() =>
  vi.fn<(url: string) => Promise<{ data: unknown }>>()
);
vi.mock("axios", () => ({ default: { get } }));

const PICTURE =
  "https://vignette.wikia.nocookie.net/avatar/images/a/ab/Any.png/revision/latest?cb=1";
const reply = (url: string, changes: object = {}) =>
  Promise.resolve({
    data: {
      _id: url.replace(ENDPOINT, ""),
      name: "<b>raw name</b>",
      photoUrl: PICTURE,
      ...changes,
    },
  });

const adapter = createAvatarAdapter();
let cards: Character[];

beforeEach(async () => {
  get.mockReset();
  get.mockImplementation((url) => reply(url));
  cards = (await adapter.loadSet()).characters.slice(0, 3);
});
afterEach(() => {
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

    expect(get.mock.calls.map(([url]) => url)).toEqual(
      cards.map(({ id }) => `${ENDPOINT}${id}`)
    );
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
    get.mockResolvedValue({
      data:
        typeof body === "object" && body._id === "same"
          ? { _id: card.id }
          : body,
    });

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
    get.mockResolvedValue({ data: [{ broken: true }, ...characters.map(({ id }) => ({ _id: id, photoUrl: PICTURE }))] });

    const result = await adapter.resolvePictures(drawn);

    expect(result).toEqual({
      characters: drawn.map((card) => ({ ...card, pictureUrl: PICTURE })),
      failures: [],
    });
    expect(get.mock.calls).toEqual([[`${ENDPOINT}?perPage=1000`]]);
  });

  it("asks card by card for what the list doesn't have", async () => {
    const { characters } = await adapter.loadSet();
    const drawn = characters.slice(0, 24);
    get.mockImplementation((url) =>
      url.includes("?")
        ? Promise.resolve({ data: drawn.slice(1).map(({ id }) => ({ _id: id, photoUrl: PICTURE })) })
        : reply(url),
    );

    const result = await adapter.resolvePictures(drawn);

    expect(result.failures).toEqual([]);
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      `${ENDPOINT}?perPage=1000`,
      `${ENDPOINT}${drawn[0]!.id}`,
    ]);
  });

  it("gives up on a request that never ends", async () => {
    vi.useFakeTimers();
    get.mockReturnValue(new Promise(() => undefined));

    const pending = adapter.resolvePictures([cards[0]!]);
    await vi.advanceTimersByTimeAsync(10_000);

    expect((await pending).failures).toEqual([
      { characterId: cards[0]!.id, reason: "request-failed" },
    ]);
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
