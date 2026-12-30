import type { Place } from "../games";

/** Of all the connections of a person, in any server, only the newest one stays. */
export interface Arrival {
  readonly personId: string;
  readonly connectionId: string;
  /** By the clock that all the servers share. */
  readonly at: number;
}

/** What the servers tell each other, because the connections of a game may be in any of them. */
export interface Announcements {
  /** The clock that all the servers share. Fails if it can't be read now. */
  readonly now: () => Promise<number>;
  /** Fails if the others can't be told now. */
  readonly connected: (arrival: Arrival) => Promise<void>;
  /** Hears every server, also this one. All of them hear everything in the same order. */
  readonly listen: (listener: Listener) => void;
}

export interface Listener {
  readonly changed: (place: Place) => void;
  /** It no longer exists, because its time was over. */
  readonly closed: (place: Place) => void;
  readonly connected: (arrival: Arrival) => void;
  /** It hears again after a time without connection. What was said meanwhile is lost. */
  readonly isBack: () => void;
}
