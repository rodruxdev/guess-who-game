import type { TFunction } from "i18next";
import { MAX_INVALID_MESSAGES } from "@whox-that/core/game";
import type { ChatMessage } from "../../session";

/** The text of a message in the player's language. */
export function messageText(t: TFunction, message: ChatMessage): string {
  if ("text" in message) return message.text;
  const { key, params } = message;
  const isMine = params.side === "player";
  switch (key) {
    case "event.turnStarted":
      return t(isMine ? "chat.yourTurn" : "chat.rivalTurn");
    case "event.guessed": {
      const name = String(params.character);
      if (isMine) return t(params.correct ? "chat.youGuessedRight" : "chat.youGuessedWrong", { name });
      return t(params.correct ? "chat.rivalGuessedRight" : "chat.rivalGuessedWrong", { name });
    }
    case "event.rivalMovedCards": {
      const lowered = Number(params.lowered);
      const raised = Number(params.raised);
      return [
        lowered > 0 ? t("chat.lowered", { count: lowered }) : "",
        raised > 0 ? t("chat.raised", { count: raised }) : "",
        t("chat.left", { count: Number(params.upCount) }),
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "event.ended":
      return t("chat.ended");
    case "chat.invalidMessage":
      return t(key, { limit: t(`numberWord.${MAX_INVALID_MESSAGES}`) });
    case "chat.dontKnow":
    case "chat.requestBetter":
    case "chat.askToClarify":
      return t(key);
  }
}
