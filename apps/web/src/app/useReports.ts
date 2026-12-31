import { useState } from "react";
import type { GameMessage } from "@whox-that/core/protocol";
import type { GameSession, SendReply } from "../session";

export interface Reports {
  /** The server says it to nobody, so only this page remembers it, while it is open. */
  readonly isReported: (messageId: string) => boolean;
  readonly report: (messageId: string) => Promise<SendReply>;
}

/** The answers of this game that the person has reported, also after its end. */
export function useReports(session: GameSession, game: GameMessage | null): Reports {
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  // Each game has a message with the same id.
  const nameOf = (messageId: string) => `${game?.id}/${messageId}`;
  return {
    isReported: (messageId) => reported.has(nameOf(messageId)),
    async report(messageId) {
      const reply = await session.reportAnswer(messageId);
      if (reply.ok) setReported((before) => new Set(before).add(nameOf(messageId)));
      return reply;
    },
  };
}
