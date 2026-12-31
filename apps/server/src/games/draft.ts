import {
  type Action,
  applyAction,
  type GameEvent,
  mentions,
  type PlayerAction,
  type Side,
} from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { RivalMove, RivalReply } from "@whox-that/core/rival";
import type { Game, Pending } from "./game";

type WithoutId<Message> = Message extends unknown ? Omit<Message, "id"> : never;

/**
 * Collects several changes to a game. Any step the rules reject throws, and as
 * nothing is shared, the original game stays as it was.
 */
export class Draft {
  private game: Game;
  private readonly now: number;

  constructor(game: Game, now: number) {
    this.game = game;
    this.now = now;
  }

  get result(): Game {
    return this.game;
  }

  do(side: Side, action: Action): this {
    const result = applyAction(this.game.state, side, action, { now: this.now });
    if (!result.ok) throw new Error(`Rejected: ${result.rejection.code}`);
    this.game = { ...this.game, state: result.state };
    result.events.forEach((event) => this.announce(event));
    return this;
  }

  /** What the person did, with its line in the chat. */
  act(action: PlayerAction, endsTheGame: boolean): this {
    this.game = { ...this.game, lastActionAt: this.now };
    this.showPlayer(action);
    const isMessage = action.type === "ask" || action.type === "answer" || action.type === "requestBetter";
    // The rival decides first whether a message is valid, unless it used up the limit.
    return isMessage && !endsTheGame ? this.hold(action) : this.do("player", action);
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
    this.moveRivalCards(move.lower, move.raise);
    return move.guess === null
      ? this.do("rival", { type: "endTurn" })
      : this.do("rival", { type: "guess", character: move.guess });
  }

  applyMismatches(mismatches: readonly number[]): this {
    this.game = { ...this.game, mismatches };
    return this;
  }

  private moveRivalCards(lower: readonly string[], raise: readonly string[]): void {
    const { positions, down } = this.game.state.sides.rival;
    let lowered = 0;
    let raised = 0;
    positions.forEach((character, position) => {
      if (lower.includes(character) && !down[position]) {
        this.do("rival", { type: "setCard", position, down: true });
        lowered += 1;
      } else if (raise.includes(character) && down[position]) {
        this.do("rival", { type: "setCard", position, down: false });
        raised += 1;
      }
    });
    if (lowered + raised === 0) return;
    const upCount = this.game.state.sides.rival.down.filter((isDown) => !isDown).length;
    this.push({ role: "system", key: "event.rivalMovedCards", params: { lowered, raised, upCount } });
  }

  private showPlayer(action: PlayerAction): void {
    if (action.type === "dontKnow") this.push({ role: "player", key: "chat.dontKnow", params: {} });
    else if (action.type === "ask" || action.type === "answer") this.say("player", action.text);
    else if (action.type === "requestBetter" || action.type === "askToClarify") {
      const { text = "" } = action;
      if (text.trim() !== "") this.say("player", text);
      else this.push({ role: "player", key: `chat.${action.type}`, params: {} });
    }
  }

  private hold(pending: Pending | null): this {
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
    const last = this.game.messages.findLastIndex(({ role }) => role === "player");
    this.game = {
      ...this.game,
      messages: this.game.messages.map((message, index) =>
        index === last && "status" in message ? { ...message, status: "invalid" } : message,
      ),
    };
    this.push({ role: "rival", key: "chat.invalidMessage", params: {} });
    return this.do("player", { type: "invalidMessage" });
  }

  private say(role: Side, text: string): this {
    this.push({ role, text, status: "sent" });
    return this;
  }

  private push(message: WithoutId<ChatMessage>): void {
    const { messages } = this.game;
    this.game = { ...this.game, messages: [...messages, { ...message, id: `m${messages.length + 1}` }] };
  }

  private announce(event: GameEvent): void {
    if (event.type === "turnStarted") {
      const { side, turnNumber } = event;
      this.push({ role: "system", key: "event.turnStarted", params: { side, turnNumber } });
    } else if (event.type === "guessed") {
      const { side, correct } = event;
      const character = this.game.characters.find(({ id }) => id === event.character)?.name ?? "";
      this.push({ role: "system", key: "event.guessed", params: { side, character, correct } });
    } else if (event.type === "ended") {
      const { winner, reason } = event.result;
      this.push({ role: "system", key: "event.ended", params: { winner: winner ?? "none", reason } });
      // Whatever waited for the rival no longer matters. After the end it has another job.
      this.game = { ...this.game, pending: null, rivalSince: null };
    }
  }
}
