import { useState } from "react";
import type { PlayerAction } from "@whox-that/core/game";
import type { GameMessage } from "@whox-that/core/protocol";
import type { GameSession, SendReply } from "../session";
import { type Refusal, refusalKey } from "./refusals";

interface Refused {
  readonly gameId: string;
  readonly version: number;
  readonly refusal: Refusal;
}

/** Sends what the person does in this game, and keeps why the last one was refused. */
export function useActions(session: GameSession, game: GameMessage | null) {
  const [isSending, setSending] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);

  async function act(action: PlayerAction): Promise<SendReply> {
    // Each card is another action, so the others don't wait for it, and neither do the buttons.
    const isCard = action.type === "setCard";
    if (!isCard) {
      setSending(true);
      setRefused(null);
    }
    const reply = await session.act(action);
    if (!isCard) setSending(false);
    const now = session.getSnapshot().game;
    if (!reply.ok && now && refusalKey(reply.error) !== null) {
      setRefused({ gameId: now.id, version: now.version, refusal: reply.error });
    }
    return reply;
  }

  function errorNow() {
    if (!refused || refused.gameId !== game?.id) return null;
    // Nobody knew if the server had done it. The game has changed, so it had.
    if (refused.refusal.code === "unreachable" && game.version > refused.version) return null;
    return refusalKey(refused.refusal);
  }

  return { act, isSending, error: errorNow(), forgetError: () => setRefused(null) };
}
