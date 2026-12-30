import { otherSide, type Side } from "@whox-that/core/game";
import type { GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { messagesFor, summaryOf, viewOf } from "../games";
import { adminChangeAt, closesAt, type Room, type RoomPerson, stateOf } from "./room";

export interface RoomMessages {
  readonly room: RoomMessage;
  /** Null while the room waits for a friend. */
  readonly game: GameMessage | null;
}

/** All that the person of one side may see, where they are always the "player". */
export const messagesOf = (room: Room, side: Side, sentAt: number): RoomMessages => ({
  room: roomMessage(room, side, sentAt),
  game: gameMessage(room, side, sentAt),
});

function roomMessage(room: Room, side: Side, sentAt: number): RoomMessage {
  const { code, version, settings, people, admin, game } = room;
  const other = otherSide(side);
  const personOf = (of: Side, { name, connection, wantsRematch }: RoomPerson): RoomMessage["player"] => ({
    name,
    connected: connection !== null,
    hasChosen: (game?.state.sides[of].secret ?? null) !== null,
    wantsRematch,
  });
  const player = people[side];
  if (!player) throw new Error("Nobody is on this side of the room");
  const rival = people[other];
  return {
    code,
    version,
    sentAt,
    settings,
    state: stateOf(room),
    gameId: game?.id ?? null,
    player: personOf(side, player),
    rival: rival && personOf(other, rival),
    admin: side === "player" ? admin : otherSide(admin),
    adminChangeAt: adminChangeAt(room),
    closesAt: closesAt(room),
  };
}

function gameMessage({ version, settings, people, game }: Room, side: Side, sentAt: number): GameMessage | null {
  return (
    game && {
      id: game.id,
      version,
      sentAt,
      language: settings.language,
      characters: game.characters,
      view: viewOf(game.state, side),
      messages: messagesFor(game, side),
      rival: { type: "person", name: people[otherSide(side)]?.name ?? null },
      rivalTyping: false,
      hasAiAnswers: false,
      summary: summaryOf(game.state, side),
    }
  );
}
