import type { Entry } from "../records";
import type { Game } from "./game";

/** Where a person is: in a game by its id, or in a room by its code. */
export interface Place {
  readonly type: "game" | "room";
  readonly id: string;
}

/** What a server has to do later in a game or a room, even if the server that saved it stops. */
export interface Work<Type extends string> {
  readonly type: Type;
  readonly id: string;
}

/** What is saved together with a game or a room. */
export interface Plan<Type extends string> {
  readonly deleteAt: number;
  /** When each work is due. Null removes it, and one that is missing here stays as it was. */
  readonly work: Readonly<Partial<Record<Type, number | null>>>;
  /** What goes to the outbox in the same step. */
  readonly entries?: readonly Entry[];
}

/** A guest has signed in, and what they are doing goes to their account. */
export interface HandOver {
  readonly from: string;
  readonly to: string;
  /** Where the account was before. */
  readonly previous: Place | null;
}

export interface WorkStore<Type extends string> {
  /**
   * Takes the work that is due. Nobody else receives it until `until`. `nextDue` is when some work is due again, also
   * the one that a server has now. Infinity if there is none.
   */
  takeWork(now: number, until: number): Promise<{ readonly work: readonly Work<Type>[]; readonly nextDue: number }>;
  /**
   * Tells when some work is due, each time that any server plans it before all the others. Also tells 0 when some of
   * that may be lost, such as after a time without connection.
   */
  onSoonerWork(tell: (due: number) => void): void;
}

/** "rival": its turn. "end": the person left and the time to come back is over. */
export type GameWork = "rival" | "end";

/** Where the games are. Each method is one step: nobody sees half of it. */
export interface GameStore extends WorkStore<GameWork> {
  /** Null if there is none, or if this version of the server can't read it. */
  load(id: string): Promise<Game | null>;
  /** The last place where this person entered. It may have ended. */
  placeOf(personId: string): Promise<Place | null>;
  /** Saves a new game as the place of its person. False if `previous` isn't their place now. */
  create(game: Game, previous: Place | null, plan: Plan<GameWork>): Promise<boolean>;
  /** Saves the next version and tells every server. False if the saved one isn't the version before it. */
  save(game: Game, plan: Plan<GameWork>): Promise<boolean>;
  /**
   * The same, for a game that now belongs to `to`: it is their place, and `from` no longer has one. Also
   * false if it isn't the place of `from` now, or if `to` isn't in `previous`.
   */
  handOver(game: Game, plan: Plan<GameWork>, handOver: HandOver): Promise<boolean>;
  /** Changes when some work is due. Does nothing if it is already done. */
  moveWork(work: Work<GameWork>, due: number): Promise<void>;
}
