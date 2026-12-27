import { z } from "zod";
import { ENDPOINT } from "../../constants";
import type { CharacterSetAdapter, PictureFailure } from "../adapter";
import { characterSetSchema, type Character } from "../character";
import { avatarPoolSchema } from "./poolSchema";

/** The only host in the API's picture links (all 483 on 2026-12-26). */
const PICTURE_HOSTS = new Set(["vignette.wikia.nocookie.net"]);

/** The API is a free service, so we ask for a few characters at a time. */
const CONCURRENT_REQUESTS = 4;
const REQUEST_TIMEOUT_MS = 10_000;

/** The only fields we use. Everything else in the response is dropped. */
const responseSchema = z.object({ _id: z.string(), photoUrl: z.string() });

/** A null link means the name card, on purpose. */
type PictureResult =
  | { url: string | null }
  | { reason: PictureFailure["reason"] };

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
      const pool = loadPool();
      const results = await mapWithLimit(characters, ({ id }) =>
        findPicture(id, pool)
      );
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

type Pool = ReturnType<typeof loadPool>;

/** The API's answer, or null when the pool says that the picture is broken. */
async function askApi(id: string, pool: Pool): Promise<{ body: unknown } | null> {
  if ((await pool).some((entry) => entry.id === id && entry.useNameCard)) {
    return null;
  }
  // Only needed once a game starts, so the first screen doesn't download it.
  const { fetchCharacters } = await import("../../services/getCharacters");
  // One id per call: fetchCharacters rejects the whole list if one id fails.
  return { body: (await fetchCharacters<unknown>(ENDPOINT, [id]))?.[0] };
}

async function findPicture(id: string, pool: Pool): Promise<PictureResult> {
  let answer: { body: unknown } | null;
  try {
    answer = await withTimeout(askApi(id, pool));
  } catch {
    return { reason: "request-failed" };
  }
  if (answer === null) return { url: null };
  const response = responseSchema.safeParse(answer.body);
  if (!response.success || response.data._id !== id) {
    return { reason: "invalid-response" };
  }
  const url = toAllowedPictureUrl(response.data.photoUrl);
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

function withTimeout<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error("The request took too long")),
      REQUEST_TIMEOUT_MS
    );
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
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
