import type { Reply } from "@whox-that/core/protocol";
import type { Rival, RivalFailure } from "@whox-that/core/rival";
import { addCalls, type AiBudget, type AiCall, type AiLimits, type NewAi, openAi } from "./ai";
import { type Game, stopRival } from "./game";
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
  /** The simple one. */
  readonly rival: Rival;
  /** Null if this server has no AI. */
  readonly ai: NewAi | null;
  readonly budget: AiBudget;
  readonly aiLimits: AiLimits;
  readonly store: GameStore;
  readonly now: () => number;
  readonly log: Log;
  /** Applies a step to the newest version of a game and saves it. */
  readonly change: (id: string, step: (game: Game) => Game) => Promise<Reply>;
}

/** Who plays in one try, and the calls of the AI in it. */
interface Player {
  readonly rival: Rival;
  readonly allCalls: () => Promise<readonly AiCall[]>;
}

/** What the rivals are doing in this server. */
export function createRivalWork(options: RivalWorkOptions) {
  const { rival: simple, ai, budget, aiLimits, store, now, log, change } = options;
  const thinking = new Map<string, { since: number; stop: () => void; done: Promise<void> }>();
  let isStopping = false;

  const giveBack = (work: Work<GameWork>) =>
    store.moveWork(work, now()).catch(() => {
      // Another server takes it later, when its lease ends.
    });

  /** For the next try, or why there can't be more. It fails without the budget, and then nobody plays. */
  async function playerFor({ rival }: Game): Promise<Player | "no_ai" | "ai_budget_spent"> {
    if (rival.type === "simple") return { rival: simple, allCalls: () => Promise.resolve([]) };
    // Such as when another server with another configuration started the game.
    if (!ai) return "no_ai";
    return (await budget.spent()) < aiLimits.calls ? openAi(ai, budget, log) : "ai_budget_spent";
  }

  /**
   * One try. Null if the rival has played, or if the game no longer waits for this. The numbers of the AI are
   * saved in the same step, and also when what it did isn't used.
   */
  async function play(game: Game, player: Player, isLast: boolean, signal: AbortSignal): Promise<RivalFailure | null> {
    const result = await askNext(player.rival, game, now(), signal);
    const calls = await player.allCalls();
    let failure: RivalFailure | null = null;
    await change(game.id, (newest) => {
      failure = null;
      const counted = calls.length === 0 ? newest : { ...newest, ai: addCalls(newest.ai, calls) };
      if (newest.rivalSince !== game.rivalSince) return counted;
      if (result.ok) {
        // The newest one, because the person can move cards while the rival thinks.
        const next = applyPlay(counted, result.value, now());
        if (typeof next !== "string") return next;
        failure = next;
      } else if (result.reason === "aborted") return counted;
      else failure = result.cause;
      return isLast ? stopRival(counted) : counted;
    });
    if (failure !== null) {
      const codes = calls.length > 0 && { calls: calls.map(({ result }) => result) };
      log.error({ gameId: game.id, reason: failure, ...codes }, "The rival failed");
    }
    return failure;
  }

  async function think(work: Work<GameWork>, since: number, signal: AbortSignal): Promise<void> {
    for (const [index, pause] of PAUSES_MS.entries()) {
      if (pause > 0) {
        await store.moveWork(work, now() + pause + LEASE_MS);
        await wait(pause, signal);
      }
      const game = await store.load(work.id);
      if (game?.rivalSince !== since) return;
      const player = await playerFor(game);
      if (typeof player === "string") {
        log.error({ gameId: work.id, reason: player }, "The AI can't play");
        await change(work.id, (newest) => (newest.rivalSince === since ? stopRival(newest, true) : newest));
        return;
      }
      if ((await play(game, player, index === PAUSES_MS.length - 1, signal)) === null) return;
    }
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
