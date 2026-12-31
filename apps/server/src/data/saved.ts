import type { HandOver, Place, Plan, Work } from "../games";
import { CHANGES_CHANNEL, CLOSINGS_CHANNEL } from "./announcements";
import type { Client, Log } from "./connection";
import { hear } from "./hearing";
import { named, nameOf } from "./names";
import { OUTBOX_KEY } from "./outbox";

/** Has the name of the last place where a person entered. */
const placeKey = (personId: string) => `place:${personId}`;

/** More than this at the same time waits for the next look. */
const MAX_WORK = 100;

/*
 * Redis runs each script as one step: nothing else happens in the middle. All of them but the last one
 * receive the same at the start:
 *
 *   KEYS   1  the value
 *          2  its list of work
 *          3  the outbox
 *          4… its people
 *   ARGV   1  the name of its place
 *          2  what must still be true
 *
 * The three that save, CREATE, SAVE and HAND_OVER, also receive:
 *
 *   ARGV   3  the text of the value
 *          4  when it is deleted
 *          5  the key of who enters, or ""
 *          6  how many pairs of work there are
 *          7… those pairs: some work, and when it is due or "" to remove it
 *          …  pairs for the outbox: the name of an entry, and its JSON
 */

/**
 * Every server knows when the next work is due, and doesn't ask until then. So they only have to hear of some work that
 * is due before all the rest. The channel has the name of the list.
 */
const PLAN_WORK = `
local function planWork(work, due)
  local nextDue = redis.call("ZRANGE", KEYS[2], 0, 0, "WITHSCORES")[2]
  redis.call("ZADD", KEYS[2], due, work)
  if not nextDue or tonumber(due) < tonumber(nextDue) then redis.call("PUBLISH", KEYS[2], due) end
end`;

/** The place of each of its people lasts as long as the value, unless they are already in another one. */
const WRITE = `
${PLAN_WORK}
redis.call("SET", KEYS[1], ARGV[3], "PXAT", ARGV[4])
local firstEntry = 7 + 2 * tonumber(ARGV[6])
for i = 7, firstEntry - 1, 2 do
  if ARGV[i + 1] == "" then redis.call("ZREM", KEYS[2], ARGV[i])
  else planWork(ARGV[i], ARGV[i + 1]) end
end
for i = firstEntry, #ARGV, 2 do redis.call("HSET", KEYS[3], ARGV[i], ARGV[i + 1]) end
for i = 4, #KEYS do
  if KEYS[i] == ARGV[5] or redis.call("GET", KEYS[i]) == ARGV[1] then
    redis.call("SET", KEYS[i], ARGV[1], "PXAT", ARGV[4])
  end
end`;

/** ARGV[2] is the place where the person was, or "". */
const CREATE = `
if redis.call("EXISTS", KEYS[1]) == 1 or (redis.call("GET", KEYS[4]) or "") ~= ARGV[2] then return 0 end
${WRITE}
return 1`;

/** Goes on only if the version of the saved value is ARGV[2]. */
const CHECK_VERSION = `
local saved = redis.call("GET", KEYS[1])
if not saved or string.match(saved, "^%d+") ~= ARGV[2] then return 0 end`;

const SAVE = `
${CHECK_VERSION}
${WRITE}
redis.call("PUBLISH", "${CHANGES_CHANNEL}", ARGV[1])
return 1`;

/**
 * KEYS[4] is the guest and KEYS[5] is their account, which is also who enters. ARGV[2] is the version of the
 * saved value, a space, and the place where the account was, or nothing.
 */
const HAND_OVER = `
local version, previous = string.match(ARGV[2], "^(%d+) (.*)$")
local saved = redis.call("GET", KEYS[1])
if not saved or string.match(saved, "^%d+") ~= version then return 0 end
if redis.call("GET", KEYS[4]) ~= ARGV[1] or (redis.call("GET", KEYS[5]) or "") ~= previous then return 0 end
${WRITE}
redis.call("DEL", KEYS[4])
redis.call("PUBLISH", "${CHANGES_CHANNEL}", ARGV[1])
return 1`;

/** ARGV[3] is some work, and ARGV[4] is when it is due. If it is already done, it stays out of the list. */
const MOVE_WORK = `
${PLAN_WORK}
if redis.call("ZSCORE", KEYS[2], ARGV[3]) then planWork(ARGV[3], ARGV[4]) end
return 1`;

const MOVE_WORK_OF_VERSION = `
${CHECK_VERSION}
${MOVE_WORK}`;

/** From ARGV[3], all its work. */
const REMOVE = `
${CHECK_VERSION}
redis.call("DEL", KEYS[1])
for i = 3, #ARGV do redis.call("ZREM", KEYS[2], ARGV[i]) end
for i = 4, #KEYS do
  if redis.call("GET", KEYS[i]) == ARGV[1] then redis.call("DEL", KEYS[i]) end
end
redis.call("PUBLISH", "${CLOSINGS_CHANNEL}", ARGV[1])
return 1`;

/**
 * KEYS[1] is the list. ARGV are now, until when the work is taken, how much, and how the keys of the
 * values start. The work of a value that is gone is removed. It returns when some work is due again, or
 * nothing, and what it has taken. It reads one more than it can take, to know that too with only one command.
 */
const TAKE_WORK = `
local nextDue, taken = false, {}
local first = redis.call("ZRANGE", KEYS[1], 0, ARGV[3], "WITHSCORES")
for i = 1, #first, 2 do
  local work, due = first[i], first[i + 1]
  if i > 2 * tonumber(ARGV[3]) or tonumber(due) > tonumber(ARGV[1]) then
    nextDue = due
    break
  end
  if redis.call("EXISTS", ARGV[4] .. string.match(work, ":(.*)")) == 1 then
    redis.call("ZADD", KEYS[1], ARGV[2], work)
    table.insert(taken, work)
  else redis.call("ZREM", KEYS[1], work) end
end
if #taken > 0 and (not nextDue or tonumber(ARGV[2]) < tonumber(nextDue)) then nextDue = ARGV[2] end
return {nextDue, taken}`;

export interface SavedOptions {
  readonly redis: Client;
  /** Hears what the servers say. */
  readonly listening: Client;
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
  listening,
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
    people: readonly string[],
    condition: string,
    others: readonly string[],
  ): Promise<boolean> {
    const isDone = await redis.eval(script, {
      keys: [keyOf(id), workKey, OUTBOX_KEY, ...people.map(placeKey)],
      arguments: [keyOf(id), condition, ...others],
    });
    return isDone === 1;
  }

  /** What the scripts that save receive from ARGV[3]. */
  function toWrite(
    id: string,
    value: Value,
    { deleteAt, work, entries = [] }: Plan<WorkType>,
    entering?: string,
  ): string[] {
    const text = `${value.version} ${JSON.stringify({ format, ...value })}`;
    const ofWork = (Object.entries(work) as [WorkType, number | null][]).map(([name, due]) => [
      nameOf({ type: name, id }),
      String(due ?? ""),
    ]);
    const ofOutbox = entries.map((entry) => [nameOf(entry), JSON.stringify(entry)]);
    return [
      text,
      String(deleteAt),
      entering === undefined ? "" : placeKey(entering),
      String(ofWork.length),
      ...ofWork.flat(),
      ...ofOutbox.flat(),
    ];
  }

  return {
    /** The work that is due, which nobody else receives until `until`, and when some work is due again. */
    async takeWork(now: number, until: number): Promise<{ work: readonly Work<WorkType>[]; nextDue: number }> {
      const reply = await redis.eval(TAKE_WORK, {
        keys: [workKey],
        arguments: [String(now), String(until), String(MAX_WORK), keyOf("")],
      });
      const [nextDue, taken] = reply as [string | null, string[]];
      return { work: taken.map((name) => named<WorkType>(name)), nextDue: nextDue === null ? Infinity : Number(nextDue) };
    },

    /** Tells when some work is due, if it is before all the rest. Tells 0 after a time without hearing the others. */
    onSoonerWork: (tell: (due: number) => void) =>
      hear(listening, log, { [workKey]: (due) => tell(Number(due)) }, () => tell(0)),

    /** Changes when some work is due. Does nothing if it is already done. */
    async moveWork(work: Work<WorkType>, due: number): Promise<void> {
      await run(MOVE_WORK, work.id, [], "", [nameOf(work), String(due)]);
    },

    /** The same. False if the saved value isn't this version, because a newer one has its own plan. */
    moveWorkOf: (id: string, { version }: Value, type: WorkType, due: number) =>
      run(MOVE_WORK_OF_VERSION, id, [], String(version), [nameOf({ type, id }), String(due)]),

    /** Null also if this server can't read it. It stays for another version of the server. */
    async load(id: string): Promise<Value | null> {
      const text = await redis.get(keyOf(id));
      if (text === null) return null;
      const value = parse(text);
      if (!value) log.error({ reason: `${type}_not_readable` }, "A saved value was ignored");
      return value;
    },

    async placeOf(personId: string): Promise<Place | null> {
      const name = await redis.get(placeKey(personId));
      return name === null ? null : named(name);
    },

    /** Saves a new value as the place of a person. False if it isn't new, or if they aren't in `previous` now. */
    create: (id: string, value: Value, personId: string, previous: Place | null, plan: Plan<WorkType>) =>
      run(CREATE, id, [personId], previous ? nameOf(previous) : "", toWrite(id, value, plan, personId)),

    /**
     * Saves the next version and announces it. It is also the new place of who is `entering`, one of its
     * people. False if the saved one isn't the version before it, and then no entry goes to the outbox.
     */
    save: (id: string, value: Value, people: readonly string[], plan: Plan<WorkType>, entering?: string) =>
      run(SAVE, id, people, String(value.version - 1), toWrite(id, value, plan, entering)),

    /**
     * The same as `save`, for a value where an account has replaced a guest. Also false if the value isn't the
     * place of the guest now, or if the account isn't in `previous`.
     */
    handOver: (
      id: string,
      value: Value,
      people: readonly string[],
      plan: Plan<WorkType>,
      { from, to, previous }: HandOver,
    ) =>
      run(
        HAND_OVER,
        id,
        [from, to, ...people.filter((personId) => personId !== to)],
        `${value.version - 1} ${previous ? nameOf(previous) : ""}`,
        toWrite(id, value, plan, to),
      ),

    /** Deletes it with all its work, and announces it. False if the saved one isn't this version. */
    remove: (id: string, { version }: Value, people: readonly string[], work: readonly WorkType[]) =>
      run(REMOVE, id, people, String(version), work.map((name) => nameOf({ type: name, id }))),
  };
}
