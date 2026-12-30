import type { TFunction } from "i18next";
import { MAX_INVALID_MESSAGES } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import type { FriendNews } from "../shown";

/** Where the simple rival took over. The server has no message for it, so only this page knows it. */
export const TOOK_OVER = { id: "took-over", role: "system", key: "page.simpleTookOver" } as const;
/** Also what the page notices by itself: the friend goes away or comes back, or the time of a step is over. */
export interface FriendLine {
  readonly id: string;
  readonly role: "system";
  readonly key: "page.friend";
  readonly params: Pick<FriendNews, "what" | "name">;
}
export type ChatLine = ChatMessage | typeof TOOK_OVER | FriendLine;

/** The news of a game that has started. `after` is how many messages come before each one. */
export const linesOf = (news: readonly FriendNews[]): readonly { after: number; line: FriendLine }[] =>
  news.flatMap(({ what, name, after }, index) =>
    what === "joined" || what === "left"
      ? []
      : [{ after, line: { id: `friend-${index}`, role: "system", key: "page.friend", params: { what, name } } }],
  );

/** What goes under a message, as a part of it. Null for most of them. */
export function markText(t: TFunction, message: ChatLine): string | null {
  if (!("status" in message) || message.status === "sent") return null;
  if (message.status === "invalid") return t("game.notCounted");
  return t(message.role === "player" ? "warning.sent" : "warning.alert");
}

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
    // The screens don't have the ready-made questions yet.
    case "chat.question":
    case "chat.yes":
    case "chat.no":
      return "";
    case "chat.invalidMessage":
      return t(message.key, { limit: t(`numberWord.${MAX_INVALID_MESSAGES}`) });
    case "chat.dontKnow":
    case "chat.requestBetter":
    case "chat.askToClarify":
      return t(message.key);
  }
}
