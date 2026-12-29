import type { Place, Plan, WorkStore } from "../games";
import { CHANGES_CHANNEL } from "./announcements";
import type { Client, Log } from "./connection";
import { named, nameOf } from "./names";

/** Has the name of the last place where a person entered. */
const personKey = (personId: string) => `person:${personId}`;

/** More than this at the same time waits for the next look. */
const MAX_WORK = 100;

/*
 * Redis runs each script as one step: nothing else happens in the middle. In both that save,
 * KEYS are the value, its list of work and its people. ARGV are the name of its place, its text, when it is
 * deleted, what must still be true, and then pairs: some work, and when it is due or "" to remove it.
 */

const WRITE = `
redis.call("SET", KEYS[1], ARGV[2], "PXAT", ARGV[3])
for i = 5, #ARGV, 2 do
  if ARGV[i + 1] == "" then redis.call("ZREM", KEYS[2], ARGV[i])
  else redis.call("ZADD", KEYS[2], ARGV[i + 1], ARGV[i]) end
end`;

/** ARGV[4] is the place where the person was, or "". */
const CREATE = `
if redis.call("EXISTS", KEYS[1]) == 1 or (redis.call("GET", KEYS[3]) or "") ~= ARGV[4] then return 0 end
${WRITE}
redis.call("SET", KEYS[3], ARGV[1], "PXAT", ARGV[3])
return 1`;

/** ARGV[4] is the version before this one. */
const SAVE = `
local saved = redis.call("GET", KEYS[1])
if not saved or string.match(saved, "^%d+") ~= ARGV[4] then return 0 end
${WRITE}
for i = 3, #KEYS do
  if redis.call("GET", KEYS[i]) == ARGV[1] then redis.call("PEXPIREAT", KEYS[i], ARGV[3]) end
end
redis.call("PUBLISH", "${CHANGES_CHANNEL}", ARGV[1])
return 1`;

/**
 * KEYS[1] is the list. ARGV are now, until when the work is taken, how much, and how the keys of the
 * values start. The work of a value that is gone is removed.
 */
const TAKE_WORK = `
local taken = {}
for _, work in ipairs(redis.call("ZRANGE", KEYS[1], "-inf", ARGV[1], "BYSCORE", "LIMIT", 0, ARGV[3])) do
  if redis.call("EXISTS", ARGV[4] .. string.match(work, ":(.*)")) == 1 then
    redis.call("ZADD", KEYS[1], ARGV[2], work)
    table.insert(taken, work)
  else redis.call("ZREM", KEYS[1], work) end
end
return taken`;

export interface SavedOptions {
  readonly redis: Client;
  readonly log: Log;
  readonly type: Place["type"];
  /** Of the values that this version of the server can read. */
  readonly format: number;
}

/**
 * Values of one type, each with its version, its pending work and its people. The key is the name of the
 * place. The value is the version, a space and a JSON. Redis only reads the version, because it refuses a
 * JSON with half an emoji, and a person can send that.
 */
export function createSaved<Value extends { readonly version: number }, WorkType extends string>({
  redis,
  log,
  type,
  format,
}: SavedOptions) {
  const keyOf = (id: string) => nameOf({ type, id });
  /** In order of time. Each item is the name of some work, such as "rival:1b9d". */
  const workKey = `work:${type}`;

  /** Null if it was saved in another format, or if it isn't one of these values at all. */
  function parse(text: string): Value | null {
    try {
      const { format: saved, ...value } = JSON.parse(text.slice(text.indexOf(" ") + 1)) as { format: number };
      return saved === format ? (value as unknown as Value) : null;
    } catch {
      return null;
    }
  }

  async function run(
    script: string,
    id: string,
    value: Value,
    people: readonly string[],
    condition: string,
    { deleteAt, work }: Plan<WorkType>,
  ): Promise<boolean> {
    const pairs = (Object.entries(work) as [WorkType, number | null][]).flatMap(([name, due]) => [
      nameOf({ type: name, id }),
      String(due ?? ""),
    ]);
    const text = `${value.version} ${JSON.stringify({ format, ...value })}`;
    const isSaved = await redis.eval(script, {
      keys: [keyOf(id), workKey, ...people.map(personKey)],
      arguments: [keyOf(id), text, String(deleteAt), condition, ...pairs],
    });
    return isSaved === 1;
  }

  const workStore: WorkStore<WorkType> = {
    async takeWork(now, until) {
      const taken = await redis.eval(TAKE_WORK, {
        keys: [workKey],
        arguments: [String(now), String(until), String(MAX_WORK), keyOf("")],
      });
      return (taken as string[]).map((name) => named<WorkType>(name));
    },
    async moveWork(work, due) {
      await redis.zAdd(workKey, { value: nameOf(work), score: due }, { condition: "XX" });
    },
  };

  return {
    ...workStore,

    /** Null also if this server can't read it. It stays for another version of the server. */
    async load(id: string): Promise<Value | null> {
      const text = await redis.get(keyOf(id));
      if (text === null) return null;
      const value = parse(text);
      if (!value) log.error({ reason: `${type}_not_readable` }, "A saved value was ignored");
      return value;
    },

    async placeOf(personId: string): Promise<Place | null> {
      const name = await redis.get(personKey(personId));
      return name === null ? null : named(name);
    },

    /** Saves a new value as the place of a person. False if it isn't new, or if they aren't in `previous` now. */
    create: (id: string, value: Value, personId: string, previous: Place | null, plan: Plan<WorkType>) =>
      run(CREATE, id, value, [personId], previous ? nameOf(previous) : "", plan),

    /**
     * Saves the next version and announces it. The place of each of its people lasts as long as the value.
     * False if the saved one isn't the version before it.
     */
    save: (id: string, value: Value, people: readonly string[], plan: Plan<WorkType>) =>
      run(SAVE, id, value, people, String(value.version - 1), plan),
  };
}
