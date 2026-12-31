import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import { type GameResult, SURRENDER_FROM, viewFor } from "@whox-that/core/game";
import { createI18n, TRANSLATIONS } from "../i18n";
import { BRAM, MIRA, play } from "@whox-that/core/rival/testing";
import { gameMessage } from "../session/testing";
import type { Language } from "@whox-that/core/shared";
import { messageText } from "./chat/messageText";
import { EndingScreen } from "./EndingScreen";
import { GameScreen } from "./GameScreen";
import { started } from "./testing";

interface Sentences {
  unknownYou: string;
  unknownRival: string;
  noCards: string;
  messages: string;
  leave: string;
  surrender: string;
  invalid: string;
}

/** Every sentence with a number of the rules, as the player reads it. */
const SENTENCES: Record<Language, Sentences> = {
  en: {
    unknownYou: 'You answered "I don\'t know" 10 times.',
    unknownRival: 'The rival answered "I don\'t know" 10 times.',
    noCards: "The rival didn't lower any cards for 3 of its turns in a row.",
    messages: "The chat reached its limit of 100 messages.",
    leave: "You can continue it within 24 hours. After that, it ends in a draw.",
    surrender:
      'You have answered "I don\'t know" 5 times. At 10, the game ends in a draw. You can also give up.',
    invalid:
      "Let's keep to the game: ask or answer about the characters, without asking for the name. Three messages like that in one turn end it.",
  },
  es: {
    unknownYou: "Respondiste «No lo sé» 10 veces.",
    unknownRival: "El rival respondió «No lo sé» 10 veces.",
    noCards: "El rival no bajó ninguna carta en sus últimos 3 turnos.",
    messages: "El chat llegó a su límite de 100 mensajes.",
    leave: "Puedes volver en las próximas 24 horas. Después termina en empate.",
    surrender:
      "Respondiste «No lo sé» 5 veces. Con 10, la partida termina en empate. También puedes rendirte.",
    invalid:
      "Sigamos con el juego: pregunta o responde sobre los personajes, sin pedir el nombre. Tres mensajes así en un turno lo terminan.",
  },
  pt: {
    unknownYou: "Você respondeu “Não sei” 10 vezes.",
    unknownRival: "O rival respondeu “Não sei” 10 vezes.",
    noCards: "O rival não abaixou nenhuma carta nas últimas 3 vezes em que jogou.",
    messages: "O chat chegou ao limite de 100 mensagens.",
    leave: "Você pode voltar nas próximas 24 horas. Depois disso, termina em empate.",
    surrender:
      "Você respondeu “Não sei” 5 vezes. Na 10ª, o jogo termina em empate. Você também pode desistir.",
    invalid:
      "Vamos continuar no jogo: pergunte ou responda sobre os personagens, sem pedir o nome. Três mensagens assim na mesma vez, e ela termina.",
  },
};

const reports = { isReported: () => false, report: vi.fn() };

describe.each(["en", "es", "pt"] as const)("the numbers of the rules in %s", (language) => {
  const sentences = SENTENCES[language];
  const i18n = createI18n(language);

  it("explain the end of the game", () => {
    const { view, ...message } = gameMessage();
    const read = (result: GameResult, unknownCount = 0) => {
      const game = { ...message, view: { ...view, own: { ...view.own, unknownCount } } };
      const summary = { result, secrets: { player: MIRA.id, rival: BRAM.id }, history: [] };
      render(
        <I18nextProvider i18n={i18n}>
          <EndingScreen
            game={game}
            summary={summary}
            isEntering={false}
            error={null}
            reports={reports}
            isClosed={false}
            isBlocked={false}
            isLost={false}
            onAgain={vi.fn()}
            onHome={vi.fn()}
          />
        </I18nextProvider>,
      );
      const text = screen.getByRole("heading", { level: 1 }).nextElementSibling?.textContent;
      cleanup();
      return text;
    };
    expect(read({ winner: null, reason: "unknown_answers" }, 10)).toBe(sentences.unknownYou);
    expect(read({ winner: null, reason: "unknown_answers" }, 9)).toBe(sentences.unknownRival);
    expect(read({ winner: null, reason: "no_discards" })).toBe(sentences.noCards);
    expect(read({ winner: null, reason: "message_limit" })).toBe(sentences.messages);
  });

  it("tell what happens after leaving or not knowing", async () => {
    const view = viewFor(
      play(
        started("rival"),
        ...Array.from({ length: SURRENDER_FROM }).flatMap(() => [
          ["rival", { type: "ask", text: "Is it tall?" }] as const,
          ["player", { type: "dontKnow" }] as const,
        ]),
        ["rival", { type: "ask", text: "Is it old?" }],
      ),
      "player",
    );
    render(
      <I18nextProvider i18n={i18n}>
        <GameScreen
          news={[]}
        game={gameMessage({ view })}
          isSmall={false}
          isChatOpen={false}
          isBlocked={false}
          isLost={false}
          error={null}
          reports={reports}
          onAct={vi.fn()}
          onChooseRival={vi.fn()}
          onLeaveAndReport={vi.fn()}
          onMovedOn={vi.fn()}
          onForgetError={vi.fn()}
          onChatOpen={vi.fn()}
          onTryAgain={vi.fn()}
          onLeave={vi.fn()}
        />
      </I18nextProvider>,
    );
    expect(screen.getByText(sentences.surrender)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: TRANSLATIONS[language].game.leave }));
    expect(screen.getByRole("dialog")).toHaveTextContent(sentences.leave);
  });

  it("warn about messages that aren't part of the game", () => {
    const message = { id: "m1", role: "rival", key: "chat.invalidMessage", params: {} } as const;
    expect(messageText(i18n.t, language, message)).toBe(sentences.invalid);
  });
});
