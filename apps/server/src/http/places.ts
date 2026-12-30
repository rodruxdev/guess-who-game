import type { Games, Place } from "../games";
import type { Rooms } from "../rooms";

/** Where each person is, in a game or in a room. */
export function createPlaces({ games, rooms }: { readonly games: Games; readonly rooms: Rooms }) {
  /** The unfinished game or the open room of a person. */
  async function placeOf(personId: string): Promise<Place | null> {
    const gameId = await games.unfinishedGameOf(personId);
    if (gameId !== null) return { type: "game", id: gameId };
    const code = await rooms.openRoomOf(personId);
    return code === null ? null : { type: "room", id: code };
  }

  return {
    placeOf,

    /** Gives the place of a guest to their account. If the account already has one, both stay as they were. */
    handOver: async (guestId: string, personId: string): Promise<void> => {
      const place = await placeOf(guestId);
      if (!place) return;
      const isFree = async () => (await placeOf(personId)) === null;
      await (place.type === "game" ? games : rooms).handOver(guestId, personId, isFree);
    },
  };
}

export type Places = ReturnType<typeof createPlaces>;
