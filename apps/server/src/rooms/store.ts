import type { HandOver, Place, Plan, WorkStore } from "../games";
import type { Room } from "./room";

/** Where the rooms are, each one with its game. Each method is one step: nobody sees half of it. */
export interface RoomStore extends WorkStore<"room"> {
  /** Null if there is none, or if this version of the server can't read it. */
  load(code: string): Promise<Room | null>;
  /** The last place where this person entered. It may no longer be open. */
  placeOf(personId: string): Promise<Place | null>;
  /**
   * Saves a new room as the place of the person who creates it. False if the code is taken, or if
   * `previous` isn't their place now.
   */
  create(room: Room, personId: string, previous: Place | null, plan: Plan<"room">): Promise<boolean>;
  /**
   * Saves the next version and tells every server. The room is also the new place of who is `entering`.
   * False if the saved one isn't the version before it.
   */
  save(room: Room, plan: Plan<"room">, entering?: string): Promise<boolean>;
  /**
   * The same, for a room where `to` has replaced `from`: it is their place, and `from` no longer has one. Also
   * false if it isn't the place of `from` now, or if `to` isn't in `previous`.
   */
  handOver(room: Room, plan: Plan<"room">, handOver: HandOver): Promise<boolean>;
  /** Changes when a server looks at it again. False if the saved one isn't this version. */
  lookLater(room: Room, due: number): Promise<boolean>;
  /** Deletes it and tells every server. False if the saved one isn't this version. */
  remove(room: Room): Promise<boolean>;
}
