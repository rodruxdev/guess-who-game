import type { GameMessage } from "@whox-that/core/protocol";
import type { SendReply, Watched } from "./connection";

interface CardMove {
  readonly position: number;
  readonly down: boolean;
}

/**
 * The cards that the person has just moved, laid over the last game of the server, which never changes. It knows no
 * rule: it shows what the person asked for, until the server has it too or refuses it.
 */
export function createCardMoves() {
  let last: Pick<Watched, "game" | "connection"> = { game: null, connection: "none" };
  /** Without a reply, in the order of the person. */
  let waiting: readonly CardMove[] = [];
  /** By position, after an `ok`. A game from before it can still arrive, so they stay until one has them. */
  const accepted = new Map<number, boolean>();
  let back: readonly number[] = [];

  /** The last wish wins. */
  const wanted = (position: number): boolean | undefined =>
    waiting.filter((move) => move.position === position).at(-1)?.down ?? accepted.get(position);

  const cardsOf = (game: GameMessage) =>
    game.view.own.cards.map((card, position) => ({ ...card, down: wanted(position) ?? card.down }));
  const downNow = () => (last.game ? cardsOf(last.game).map(({ down }) => down) : []);

  /** Forgets some of them, and notes which cards change on the screen. */
  function undo(forget: () => void): void {
    const before = downNow();
    forget();
    const changed = downNow().flatMap((down, position) => (down === before[position] ? [] : [position]));
    back = [...new Set([...back, ...changed])];
  }

  function forgetAll(): void {
    waiting = [];
    accepted.clear();
  }

  return {
    /** The positions that went back since the person moved a card for the last time. */
    get back() {
      return back;
    },

    /** The game with these cards. The same object if it already has them. */
    layOver(game: GameMessage | null): GameMessage | null {
      if (!game) return null;
      const { view } = game;
      const cards = cardsOf(game);
      if (cards.every(({ down }, position) => down === view.own.cards[position]?.down)) return game;
      const upCount = cards.filter(({ down }) => !down).length;
      return { ...game, view: { ...view, own: { ...view.own, cards, upCount } } };
    },

    /** Shows it from now on. The result wants the reply of the server. */
    add({ position, down }: CardMove): (reply: SendReply) => void {
      const move = { position, down };
      waiting = [...waiting, move];
      back = [];
      return (reply) => {
        // Another game or a newer connection has already decided it.
        if (!waiting.includes(move)) return;
        // Nobody knows if the server did it. The connection asks for the game again, which says it.
        if (!reply.ok && reply.error.code === "unreachable") return;
        undo(() => {
          waiting = waiting.filter((other) => other !== move);
          if (reply.ok) accepted.set(position, down);
        });
      };
    },

    /** With everything that changes in the connection. */
    follow({ game, connection }: Watched): void {
      const former = last;
      last = { game, connection };
      const isOver = connection === "none" || game?.id !== former.game?.id || game?.view.phase === "ended";
      if (isOver) {
        forgetAll();
        back = [];
      } else if (connection === "connected" && former.connection !== "connected") {
        // The server does one thing after another. So the game that it sent before this has all that it accepted.
        undo(forgetAll);
      } else if (game !== former.game) {
        for (const [position, down] of accepted) {
          if (game?.view.own.cards[position]?.down === down) accepted.delete(position);
        }
      }
    },
  };
}
