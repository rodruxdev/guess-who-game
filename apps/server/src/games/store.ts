import type { Game } from "./game";

/** What a server has to do later in a game, even if the server that saved it stops. */
export interface Work {
  /** "rival": its turn. "end": the person left and the time to come back is over. */
  readonly type: "rival" | "end";
  readonly gameId: string;
}

/** What is saved together with a game. */
export interface Plan {
  readonly deleteAt: number;
  /** When each work is due. Null removes it, and one that is missing here stays as it was. */
  readonly work: Readonly<Partial<Record<Work["type"], number | null>>>;
}

/** Where the games are. Each method is one step: nobody sees half of it. */
export interface GameStore {
  /** Null if there is none, or if this version of the server can't read it. */
  load(id: string): Promise<Game | null>;
  /** The id of the last game that this person started. The game may have ended. */
  lastGameOf(personId: string): Promise<string | null>;
  /** Saves a new game as the last one of its person. False if `previousId` isn't their last game now. */
  create(game: Game, previousId: string | null, plan: Plan): Promise<boolean>;
  /** Saves the next version and tells every server. False if the saved one isn't the version before it. */
  save(game: Game, plan: Plan): Promise<boolean>;
  /** The work that is due. Nobody else receives it until `until`. */
  takeWork(now: number, until: number): Promise<readonly Work[]>;
  /** Changes when some work is due. Does nothing if it is already done. */
  moveWork(work: Work, due: number): Promise<void>;
}
