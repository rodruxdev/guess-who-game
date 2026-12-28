import type { Character } from "@whox-that/core/characters";
import {
  type Action,
  applyAction,
  type GameEvent,
  type GameState,
  mentions,
  type PlayerAction,
  type Side,
} from "@whox-that/core/game";
import type { RivalMove, RivalReply } from "@whox-that/core/rival";
import type { SavedGame } from "./savedGame";
import type { ChatMessage, MessageKey, MessageParams } from "./types";

/** A message of the player that waits for the rival's reaction. */
export type Pending = NonNullable<SavedGame["pending"]>;

export interface SessionGame {
  readonly characters: readonly Character[];
  /** Without the pending message: only the rival can tell whether it is valid. */
  readonly state: GameState;
  readonly pending: Pending | null;
  readonly messages: readonly ChatMessage[];
  /** The number of the last message, which keeps their ids unique. */
  readonly messageNumber: number;
}

/** The game as if the pending message were already accepted. */
export function currentState({ state, pending }: SessionGame, now: number): GameState {
  if (!pending) return state;
  const result = applyAction(state, "player", pending, { now });
  if (!result.ok) throw new Error("The pending message no longer fits the game");
  return result.state;
}

/**
 * Collects several changes to a game. Any step the rules reject throws, and as
 * nothing is shared, the original game stays as it was.
 */
export class Draft {
  private game: SessionGame;
  private readonly now: number;

  constructor(game: SessionGame, now: number) {
    this.game = game;
    this.now = now;
  }

  get result(): SessionGame {
    return this.game;
  }

  do(side: Side, action: Action): this {
    const result = applyAction(this.game.state, side, action, { now: this.now });
    if (!result.ok) throw new Error(`Rejected: ${result.rejection.code}`);
    this.game = { ...this.game, state: result.state };
    result.events.forEach((event) => this.announce(event));
    return this;
  }

  say(role: "player" | "rival", text: string): this {
    return this.push((id) => ({ id, role, text, status: "sent" }));
  }

  event(role: ChatMessage["role"], key: MessageKey, params: MessageParams = {}): this {
    return this.push((id) => ({ id, role, key, params }));
  }

  /** The player's side of the chat, including the actions sent without text. */
  showPlayer(action: PlayerAction): this {
    if (action.type === "dontKnow") return this.event("player", "chat.dontKnow");
    if (action.type === "ask" || action.type === "answer") return this.say("player", action.text);
    if (action.type === "requestBetter" || action.type === "askToClarify") {
      const { text = "" } = action;
      return text.trim() === ""
        ? this.event("player", `chat.${action.type}`)
        : this.say("player", text);
    }
    return this;
  }

  hold(pending: Pending | null): this {
    this.game = { ...this.game, pending };
    return this;
  }

  private takePending(): Pending | null {
    const { pending } = this.game;
    this.hold(null);
    return pending;
  }

  private acceptPending(): void {
    const pending = this.takePending();
    if (pending) this.do("player", pending);
  }

  /** The rival judged the pending message off-topic, abusive or fishing for the name. */
  private refusePending(): this {
    if (!this.takePending()) throw new Error("There is no message to refuse");
    const last = this.game.messages.findIndex(
      (message) => message === this.game.messages.filter(({ role }) => role === "player").at(-1),
    );
    this.game = {
      ...this.game,
      messages: this.game.messages.map((message, index) =>
        index === last && "status" in message ? { ...message, status: "invalid" } : message,
      ),
    };
    return this.event("rival", "chat.invalidMessage").do("player", { type: "invalidMessage" });
  }

  applyReply(reply: RivalReply): this {
    if (reply.type === "invalidMessage") return this.refusePending();
    this.acceptPending();
    const { text, type } = reply;
    // The rules check answers; "I can't answer that" is only shown in the chat.
    const { sides, names } = this.game.state;
    const own = sides.rival.secret;
    if (own === null || mentions(text, names[own] ?? [])) throw new Error("Names the character");
    this.say("rival", text);
    return this.do("rival", type === "dontKnow" ? { type } : { type, text });
  }

  applyMove(move: RivalMove): this {
    if (move.type === "notAnAnswer") {
      if (move.as === "invalidMessage") return this.refusePending();
      if (!this.takePending()) throw new Error("There is no answer to replace");
      return this.do("player", { type: "dontKnow" });
    }
    this.acceptPending();
    if (move.type === "guess") return this.do("rival", move);
    if (move.type !== "cards") return this.say("rival", move.text).do("rival", move);

    if (this.game.state.phase === "reviewing") this.do("rival", { type: "accept" });
    const { positions, down } = this.game.state.sides.rival;
    let lowered = 0;
    let raised = 0;
    positions.forEach((character, position) => {
      if (move.lower.includes(character) && !down[position]) {
        this.do("rival", { type: "setCard", position, down: true });
        lowered += 1;
      } else if (move.raise.includes(character) && down[position]) {
        this.do("rival", { type: "setCard", position, down: false });
        raised += 1;
      }
    });
    const upCount = this.game.state.sides.rival.down.filter((isDown) => !isDown).length;
    if (lowered + raised > 0) {
      this.event("system", "event.rivalMovedCards", { lowered, raised, upCount });
    }
    return move.guess === null
      ? this.do("rival", { type: "endTurn" })
      : this.do("rival", { type: "guess", character: move.guess });
  }

  private push(create: (id: string) => ChatMessage): this {
    const messageNumber = this.game.messageNumber + 1;
    const messages = [...this.game.messages, create(`m${messageNumber}`)];
    this.game = { ...this.game, messageNumber, messages };
    return this;
  }

  private announce(event: GameEvent): void {
    if (event.type === "turnStarted") {
      this.event("system", "event.turnStarted", { side: event.side, turnNumber: event.turnNumber });
    } else if (event.type === "guessed") {
      const guessed = this.game.characters.find(({ id }) => id === event.character);
      this.event("system", "event.guessed", {
        side: event.side,
        character: guessed?.name ?? "",
        correct: event.correct,
      });
    } else if (event.type === "ended") {
      const { winner, reason } = event.result;
      this.event("system", "event.ended", { winner: winner ?? "none", reason });
    }
  }
}
