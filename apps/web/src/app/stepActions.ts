import type { TFunction } from "i18next";
import type { MouseEvent } from "react";
import type { Character } from "@whox-that/core/characters";
import type { GameView, PlayerAction } from "@whox-that/core/game";
import type { Step } from "./step";

export interface StepAction {
  readonly key: string;
  readonly label: string;
  readonly onClick: (event: MouseEvent) => void;
  /** The others only open a dialog. */
  readonly sends?: boolean;
  /** It responds to the last message, so it is only offered in the chat, next to it. */
  readonly isReply?: boolean;
  /** The label has a name in it, which can be too long for one line. */
  readonly hasName?: boolean;
}

export interface StepActions {
  /** The way on, and the only orange button. Without it, the player writes or waits. */
  readonly main?: StepAction;
  readonly others: readonly StepAction[];
}

interface Context {
  t: TFunction;
  /** In the language of the chat, which can be another one. */
  tChat: TFunction;
  view: GameView;
  characters: readonly Character[];
  onAct: (action: PlayerAction) => void;
  onGuess: (ids: readonly string[]) => void;
  /** For the simple rival. The AI has `onChooseRival`. */
  onTryAgain: () => void;
  onChooseRival: (choice: "simple" | "tryAgain") => void;
}

/** The second click of a double click would press the button that took the place of the first. */
export const once = (action: () => void) => (event: MouseEvent) => {
  if (event.detail < 2) action();
};

/** Everything a step offers besides writing. StepButtons.tsx decides where each button goes. */
export function actionsOf(step: Step, context: Context): StepActions {
  const { t, tChat, view, characters, onAct, onGuess, onTryAgain, onChooseRival } = context;
  const guess: StepAction = {
    key: "guess",
    label: t("action.guess"),
    onClick: () => onGuess(characters.map(({ id }) => id)),
  };
  const endTurn: StepAction = {
    key: "end",
    label: t("action.endTurn"),
    onClick: once(() => onAct({ type: "endTurn" })),
    sends: true,
  };
  const reply = (key: string, label: string, action: PlayerAction): StepAction => ({
    key,
    label,
    onClick: once(() => onAct(action)),
    sends: true,
    isReply: true,
  });

  const retry = (action: () => void): StepAction => ({
    key: "retry",
    label: t("action.retry"),
    onClick: once(action),
    sends: true,
  });

  switch (step) {
    case "ask":
    case "askAgain":
      return { others: [guess, endTurn] };
    case "review":
      return {
        main: reply("accept", t("action.accept"), { type: "accept" }),
        others: [
          guess,
          endTurn,
          reply("better", t("action.better", { count: view.requestsLeft }), { type: "requestBetter" }),
        ],
      };
    case "lower":
      return { main: endTurn, others: [guess] };
    case "lastCard": {
      const lastUp = characters.find(({ id }) =>
        view.own.cards.some(({ character, down }) => character === id && !down),
      );
      return {
        main: lastUp && {
          key: "last",
          label: t("action.guessName", { name: lastUp.name }),
          onClick: once(() => onGuess([lastUp.id])),
          hasName: true,
        },
        others: [endTurn],
      };
    }
    case "answer":
    case "answerBetter": {
      const dontKnow = reply("dontKnow", t("action.dontKnow"), { type: "dontKnow" });
      if (view.mode === "human") {
        return {
          others: [
            reply("yes", t("action.yes"), { type: "answerReady", answer: "yes" }),
            reply("no", t("action.no"), { type: "answerReady", answer: "no" }),
            dontKnow,
          ],
        };
      }
      const clarify = t("action.clarify", { count: view.clarificationsLeft });
      return {
        others: [
          reply("yes", t("action.yes"), { type: "answer", text: tChat("action.yes") }),
          reply("no", t("action.no"), { type: "answer", text: tChat("action.no") }),
          dontKnow,
          ...(view.clarificationsLeft > 0 ? [reply("clarify", clarify, { type: "askToClarify" })] : []),
        ],
      };
    }
    case "failed":
      return { main: retry(onTryAgain), others: [] };
    case "stopped":
    case "resting": {
      const askAi = retry(() => onChooseRival("tryAgain"));
      const goOn = {
        key: "simple",
        label: t("action.goOnWithSimple"),
        onClick: once(() => onChooseRival("simple")),
        sends: true,
      };
      // While the AI rests, asking it again would stop at once.
      return step === "resting" ? { main: goOn, others: [askAi] } : { main: askAi, others: [goOn] };
    }
    case "waitAnswer":
    case "waitBetter":
    case "rivalThinks":
    case "rivalLowers":
      return { others: [] };
  }
}
