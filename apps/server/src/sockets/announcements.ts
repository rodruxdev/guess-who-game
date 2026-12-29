/** What the servers tell each other, because the connections of a game may be in any of them. */
export interface Announcements {
  /** Fails if the others can't be told now. */
  readonly newConnection: (personId: string, connectionId: string) => Promise<void>;
  /** Hears every server, also this one. All of them hear everything in the same order. */
  readonly listen: (listener: Listener) => void;
}

export interface Listener {
  readonly gameChanged: (gameId: string) => void;
  readonly newConnection: (personId: string, connectionId: string) => void;
  /** It hears again after a time without connection. What was said meanwhile is lost. */
  readonly isBack: () => void;
}
