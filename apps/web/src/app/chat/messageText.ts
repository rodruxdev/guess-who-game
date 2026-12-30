import type { TFunction } from "i18next";
import { MAX_INVALID_MESSAGES } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { FriendNews } from "../shown";

/** Where the simple rival took over. The server has no message for it, so only this page knows it. */
export const TOOK_OVER = { id: "took-over", role: "system", key: "page.simpleTookOver" } as const;
/** The friend goes away or comes back. The page notices it too. */
export interface FriendLine {
  readonly id: string;
  readonly role: "system";
  readonly key: "page.friend";
  readonly params: Pick<FriendNews, "what" | "name">;
}
export type ChatLine = ChatMessage | typeof TOOK_OVER | FriendLine;

/** The text of a message in the player's language. */
export function messageText(t: TFunction, message: ChatLine): string {
  if ("text" in message) return message.text;
  switch (message.key) {
    case "event.turnStarted":
      return t(message.params.side === "player" ? "chat.yourTurn" : "chat.rivalTurn");
    case "event.guessed": {
      const { side, character: name, correct } = message.params;
      if (side === "player") return t(correct ? "chat.youGuessedRight" : "chat.youGuessedWrong", { name });
      return t(correct ? "chat.rivalGuessedRight" : "chat.rivalGuessedWrong", { name });
    }
    case "event.rivalMovedCards": {
      const { lowered, raised, upCount } = message.params;
      return [
        lowered > 0 ? t("chat.lowered", { count: lowered }) : "",
        raised > 0 ? t("chat.raised", { count: raised }) : "",
        t("chat.left", { count: upCount }),
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "page.simpleTookOver":
      return t("chat.simpleTookOver");
    case "page.friend":
      return t(`friend.${message.params.what}`, { friend: message.params.name ?? t("guest") });
    case "event.ended":
      return t("chat.ended");
    case "chat.invalidMessage":
      return t(message.key, { limit: t(`numberWord.${MAX_INVALID_MESSAGES}`) });
    case "chat.dontKnow":
    case "chat.requestBetter":
    case "chat.askToClarify":
      return t(message.key);
  }
}
