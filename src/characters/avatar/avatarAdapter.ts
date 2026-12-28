import { z } from "zod";
import type { CharacterSetAdapter, PictureFailure } from "../adapter";
import { characterSetSchema, type Character } from "../character";
import { avatarPoolSchema } from "./poolSchema";

const API = "https://last-airbender-api.fly.dev/api/v1/characters/";

/** The only host in the API's picture links (all 483 on 2026-12-26). */
const PICTURE_HOSTS = new Set(["vignette.wikia.nocookie.net"]);

/** The API is a free service, so we ask for a few characters at a time. */
const CONCURRENT_REQUESTS = 4;
const REQUEST_TIMEOUT_MS = 10_000;

/** The only fields we use. Everything else in the response is dropped. */
const responseSchema = z.object({ _id: z.string(), photoUrl: z.string() });

type PictureResult = { url: string } | { reason: PictureFailure["reason"] };

/** The API's whole list takes one request. For a few cards, asking one by one is lighter. */
const WHOLE_LIST = "?perPage=1000";
const LIST_FROM = 12;

async function loadPool() {
  const { default: file } = await import("./pool.json");
  return avatarPoolSchema.parse(file);
}

export function createAvatarAdapter(): CharacterSetAdapter {
  return {
    async loadSet() {
      const pool = await loadPool();
      return characterSetSchema.parse({
        id: "avatar-the-last-airbender",
        name: "Avatar: The Last Airbender",
        characters: pool.map(({ id, name, attributes }) => ({
          id,
          name,
          pictureUrl: null,
          attributes,
        })),
      });
    },

    async resolvePictures(characters) {
      const links = characters.length >= LIST_FROM ? await listPictures() : null;
      // Once a card gets no answer, the ones still waiting would only make the player wait more.
      let isSilent = false;
      const results = await mapWithLimit(characters, async ({ id }): Promise<PictureResult> => {
        const link = links?.get(id);
        if (link !== undefined) return checkPicture(link);
        return isSilent ? { reason: "request-failed" } : findPicture(id, () => (isSilent = true));
      });
      const resolved: Character[] = [];
      const failures: PictureFailure[] = [];
      characters.forEach((character, index) => {
        const result = results[index]!;
        const pictureUrl = "url" in result ? result.url : null;
        resolved.push({ ...character, pictureUrl });
        if ("reason" in result) {
          failures.push({ characterId: character.id, reason: result.reason });
        }
      });
      return { characters: resolved, failures };
    },
  };
}

class NoAnswer extends Error {}

/** Rejects if the request fails or, with `NoAnswer`, if it takes too long, which also cancels it. */
async function askApi(path: string): Promise<unknown> {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API}${path}`, { signal: request.signal });
    if (!response.ok) throw new Error(`The API answered with status ${response.status}`);
    return parseJson(await response.text());
  } catch (error) {
    throw request.signal.aborted ? new NoAnswer() : error;
  } finally {
    clearTimeout(timer);
  }
}

/** Null for anything else, such as an error page. The schemas reject it. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Picture links by id. Null if the list can't be used, so each card asks for its own. */
async function listPictures(): Promise<Map<string, string> | null> {
  try {
    const list = z.array(z.unknown()).parse(await askApi(WHOLE_LIST));
    // One bad entry doesn't spoil the others.
    return new Map(
      list.flatMap((entry) => {
        const { success, data } = responseSchema.safeParse(entry);
        return success ? [[data._id, data.photoUrl] as const] : [];
      })
    );
  } catch {
    return null;
  }
}

async function findPicture(id: string, onNoAnswer: () => void): Promise<PictureResult> {
  let body: unknown;
  try {
    body = await askApi(id);
  } catch (error) {
    if (error instanceof NoAnswer) onNoAnswer();
    return { reason: "request-failed" };
  }
  const response = responseSchema.safeParse(body);
  if (!response.success || response.data._id !== id) {
    return { reason: "invalid-response" };
  }
  return checkPicture(response.data.photoUrl);
}

function checkPicture(link: string): PictureResult {
  const url = toAllowedPictureUrl(link);
  return url === null ? { reason: "picture-not-allowed" } : { url };
}

function toAllowedPictureUrl(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const allowed =
    url.protocol === "https:" &&
    // `host` includes any port that isn't the default one.
    PICTURE_HOSTS.has(url.host) &&
    url.username === "" &&
    url.password === "";
  return allowed ? url.href : null;
}

/** Like `Promise.all(items.map(run))`, with a few items running at a time. */
async function mapWithLimit<T, R>(
  items: readonly T[],
  run: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  // The workers share this iterator, so each item is taken once.
  const queue = items.entries();
  const worker = async () => {
    for (const [index, item] of queue) results[index] = await run(item);
  };
  await Promise.all(Array.from({ length: CONCURRENT_REQUESTS }, worker));
  return results;
}
