import type { Reply } from "@whox-that/core/protocol";
import type { Rival, RivalFailure } from "@whox-that/core/rival";
import type { Game } from "./game";
import type { Log } from "./log";
import { applyPlay, askNext } from "./rivalTurn";
import type { GameStore, GameWork, Work } from "./store";
import { wait } from "./wait";

/**
 * The lease: how long a server has some work for itself. `askRival` waits 20 seconds at most, and the
 * rest is to save. If the server dies, another one takes the work after this.
 */
export const LEASE_MS = 25_000;

/** Before each try. */
const PAUSES_MS = [0, 1_000, 3_000];

export interface RivalWorkOptions {
  readonly rival: Rival;
  readonly store: GameStore;
  readonly now: () => number;
  readonly log: Log;
  /** Applies a step to the newest version of a game and saves it. */
  readonly change: (id: string, step: (game: Game) => Game) => Promise<Reply>;
}

/** What the rivals are doing in this server. */
export function createRivalWork({ rival, store, now, log, change }: RivalWorkOptions) {
  const thinking = new Map<string, { since: number; stop: () => void; done: Promise<void> }>();
  let isStopping = false;

  const giveBack = (work: Work<GameWork>) =>
    store.moveWork(work, now()).catch(() => {
      // Another server takes it later, when its lease ends.
    });

  /** Null if the rival has played, or if the game no longer waits for this. */
  async function play(game: Game, signal: AbortSignal): Promise<RivalFailure | null> {
    const result = await askNext(rival, game, now(), signal);
    if (!result.ok) return result.reason === "aborted" ? null : result.cause;
    let failure: RivalFailure | null = null;
    await change(game.id, (newest) => {
      if (newest.rivalSince !== game.rivalSince) return newest;
      // The newest one, because the person can move cards while the rival thinks.
      const next = applyPlay(newest, result.value, now());
      if (typeof next !== "string") return next;
      failure = next;
      return newest;
    });
    return failure;
  }

  async function think(work: Work<GameWork>, since: number, signal: AbortSignal): Promise<void> {
    for (const pause of PAUSES_MS) {
      if (pause > 0) {
        await store.moveWork(work, now() + pause + LEASE_MS);
        await wait(pause, signal);
      }
      const game = await store.load(work.id);
      if (game?.rivalSince !== since) return;
      const failure = await play(game, signal);
      if (failure === null) return;
      log.error({ gameId: work.id, reason: failure }, "The rival failed");
    }
    await change(work.id, (game) => (game.rivalSince === since ? { ...game, rivalSince: null } : game));
  }

  return {
    /** Starts what the game waits for, without waiting for the rival. */
    async start({ id, rivalSince }: Pick<Game, "id" | "rivalSince">): Promise<void> {
      if (rivalSince === null) return;
      const work: Work<GameWork> = { type: "rival", id };
      if (isStopping) return giveBack(work);
      const current = thinking.get(id);
      if (current?.since === rivalSince) return;
      current?.stop();

      const controller = new AbortController();
      const done = think(work, rivalSince, controller.signal)
        // The work stays in the list, and a server takes it again later.
        .catch((err: unknown) => log.error({ gameId: id, err }, "The rival's turn wasn't saved"))
        .finally(() => {
          if (thinking.get(id)?.done === done) thinking.delete(id);
        });
      thinking.set(id, { since: rivalSince, stop: () => controller.abort(), done });
    },

    /** Leaves everything as it is, for another server. */
    async stop(): Promise<void> {
      isStopping = true;
      const unfinished = [...thinking];
      for (const [, { stop }] of unfinished) stop();
      await Promise.all(unfinished.map(([, { done }]) => done));
      await Promise.all(unfinished.map(([id]) => giveBack({ type: "rival", id })));
    },
  };
}
