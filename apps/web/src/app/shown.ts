import type { GameMessage, RoomMessage } from "@whox-that/core/protocol";
import type { Nickname } from "@whox-that/core/shared";
import type { SessionSnapshot } from "../session";

export type Screen = "home" | "waiting" | "choose" | "game" | "call" | "ending";

/** Something that has just happened in a room. The server only sends how the room is now. */
export interface FriendNews {
  /** In the last two, the time of a step was over: the friend didn't ask or answer, or the person didn't. */
  readonly what: "left" | "away" | "back" | "joined" | "late" | "youLate";
  /** Of the friend. */
  readonly name: Nickname | null;
  /** How many messages the chat had. */
  readonly after: number;
}

/** What is on the screen. It can be older than what arrived, because the last game stays until the next one is there. */
export interface Shown {
  readonly screen: Screen;
  readonly game: GameMessage | null;
  /** Null outside a room. */
  readonly room: RoomMessage | null;
  /** The name of the friend of this game, also after they leave. */
  readonly friend: Nickname | null;
  /** Since this game or this wait started. On the final screen, since the end. */
  readonly news: readonly FriendNews[];
  /** On the final screen: the person wants the next game, so it can take the place of this one. */
  readonly goesOn: boolean;
  /** What it was made from. */
  readonly from: Pick<SessionSnapshot, "room" | "game"> | null;
}

export const HOME: Shown = {
  screen: "home",
  game: null,
  room: null,
  friend: null,
  news: [],
  goesOn: false,
  from: null,
};

function screenOf({ view: { phase } }: GameMessage): Screen {
  if (phase === "ended") return "ending";
  if (phase === "choosing") return "choose";
  return phase === "calling" ? "call" : "game";
}

function whatFriendDid(former: Shown, { rival: now }: RoomMessage): readonly FriendNews[] {
  if (!former.room) return [];
  const { rival: before } = former.room;
  const tell = (what: FriendNews["what"], { name } = now ?? before!) => [
    { what, name, after: former.game?.messages.length ?? 0 },
  ];
  if (!now) return before ? tell("left") : [];
  if (!before) return tell("joined");
  if (before.connected === now.connected) return [];
  if (!now.connected) return tell("away");
  // Who joins connects a moment later.
  return former.news.at(-1)?.what === "joined" ? [] : tell("back");
}

function whoWasLate(former: GameMessage | null, now: GameMessage, name: Nickname | null): readonly FriendNews[] {
  if (former?.id !== now.id) return [];
  const { own, other, claimWinAt } = now.view;
  const after = former.messages.length;
  const isLate = other.missedTurns > former.view.other.missedTurns;
  return [
    ...(own.missedTurns > former.view.own.missedTurns ? [{ what: "youLate", name, after } as const] : []),
    // After two in a row, AwayNotice.tsx says that the friend isn't playing.
    ...(isLate && claimWinAt !== 0 ? [{ what: "late", name, after } as const] : []),
  ];
}

/** The same object if nothing has arrived. */
export function nextShown(former: Shown, { place, room, game }: SessionSnapshot): Shown {
  if (place === null) return HOME;
  if (former.from && former.from.room === room && former.from.game === game) return former;
  const from = { room, game };
  if (!room) return game ? { ...HOME, screen: screenOf(game), game, from } : { ...former, from };

  const here = former.room?.code === room.code ? former : HOME;
  const did = whatFriendDid(here, room);
  const isSame = here.room !== null && here.game?.id === (room.gameId ?? undefined);
  if (here.screen === "ending" && !isSame && !here.goesOn) {
    // The friend left and maybe somebody else joined. The person can still look at the end of their game.
    return { ...here, room, news: [...here.news, ...did], from };
  }
  const news = isSame ? [...here.news, ...did] : did;
  if (game) {
    const friend = room.rival ? room.rival.name : isSame ? here.friend : null;
    const screen = screenOf(game);
    const hasJustEnded = screen === "ending" && here.screen !== "ending";
    return {
      screen,
      game,
      room,
      friend,
      news: hasJustEnded ? [] : [...news, ...whoWasLate(here.game, game, friend)],
      goesOn: room.rival !== null && ((isSame && here.goesOn) || room.player.wantsRematch),
      from,
    };
  }
  if (room.state === "waiting") return { ...HOME, screen: "waiting", room, news, from };
  // The game comes right after its room.
  return { ...former, from };
}

/** The person has asked for the next game. */
export const goOn = (shown: Shown): Shown => ({ ...shown, goesOn: true, from: null });
