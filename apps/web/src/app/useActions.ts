import { useState } from "react";
import type { PlayerAction } from "@whox-that/core/game";
import type { FriendReason, GameSession, SendReply, SessionSnapshot } from "../session";
import { type Refusal, refusalKey } from "./refusals";

interface Refused {
  readonly part: string;
  readonly version: number;
  readonly refusal: Refusal;
  readonly action: PlayerAction["type"] | undefined;
}

type Situation = Pick<SessionSnapshot, "game" | "room">;

/** The part of the game or of the room. The errors of one say nothing in the next. */
function partOf({ game, room }: Situation): string {
  if (!game) return room?.code ?? "";
  const { phase } = game.view;
  return `${game.id}/${phase === "choosing" || phase === "ended" ? phase : "playing"}`;
}
const versionOf = ({ game, room }: Situation): number => room?.version ?? game?.version ?? 0;

/** Something had just changed, or nobody knew if the server had done it. So the next message shows how it is now. */
const isOver = (refusal: Refusal): boolean =>
  "rejection" in refusal
    ? refusal.rejection.code === "claim_not_available"
    : ["unreachable", "not_available", "not_admin"].includes(refusal.code);

/** Sends what the person does in this game or room, and keeps why the last one was refused. */
export function useActions(session: GameSession, situation: Situation) {
  const [isSending, setSending] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);

  async function follow(send: () => Promise<SendReply>, action?: PlayerAction["type"]): Promise<SendReply> {
    // Each card is another action, so the others don't wait for it, and neither do the buttons.
    const isCard = action === "setCard";
    const part = partOf(session.getSnapshot());
    if (!isCard) {
      setSending(true);
      setRefused(null);
    }
    const reply = await send();
    if (!isCard) setSending(false);
    // This card worked, so the problem of another one is over.
    if (isCard && reply.ok) setRefused((last) => (last?.action === action ? null : last));
    const now = session.getSnapshot();
    // Without the room, its page says it.
    const isSaid = !reply.ok && reply.error.code !== "room_not_found" && refusalKey(reply.error) !== null;
    if (isSaid) {
      setRefused({ part, version: versionOf(now), refusal: reply.error, action });
    }
    return reply;
  }

  function errorNow() {
    if (!refused || refused.part !== partOf(situation)) return null;
    if (isOver(refused.refusal) && versionOf(situation) > refused.version) return null;
    return refusalKey(refused.refusal, refused.action === "guess");
  }

  return {
    act: (action: PlayerAction, sendAnyway?: boolean) => follow(() => session.act(action, sendAnyway), action.type),
    chooseRival: (choice: "simple" | "tryAgain") => follow(() => session.chooseRival(choice)),
    start: () => follow(session.start),
    rematch: () => follow(session.rematch),
    reportFriend: (reason: FriendReason | null) => follow(() => session.reportFriend(reason)),
    leaveRoom: () => follow(session.leaveRoom),
    isSending,
    error: errorNow(),
    forgetError: () => setRefused(null),
  };
}
