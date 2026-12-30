import type { TFunction } from "i18next";
import { MAX_INVALID_MESSAGES } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";

/** The text of a message in the player's language. */
export function messageText(t: TFunction, message: ChatMessage): string {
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
