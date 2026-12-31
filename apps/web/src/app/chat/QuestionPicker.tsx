import { type RefObject, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type Character, questionsFor } from "@whox-that/core/characters";
import type { GameView } from "@whox-that/core/game";
import { type QuestionCode, questionText, type Topic } from "@whox-that/core/shared";
import { useLanguage } from "../friend";
import { once } from "../stepActions";
import { Choices } from "../ui/Choices";
import { SendButton } from "../ui/SendButton";

interface Props {
  characters: readonly Character[];
  history: GameView["history"];
  topic: Topic;
  /** How far down the person was in each topic. */
  places: RefObject<Partial<Record<Topic, number>>>;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  onTopic: (topic: Topic) => void;
  onPlace: (scrollTop: number) => void;
  onAsk: (question: QuestionCode) => void;
}

/** The ready-made questions for a friend, by topic. A click asks one. */
export function QuestionPicker(props: Props) {
  const { characters, history, topic, places, isBlocked, onTopic, onPlace, onAsk } = props;
  const { t } = useTranslation();
  const language = useLanguage();
  const list = useRef<HTMLUListElement>(null);
  const questions = questionsFor(characters);
  const topics = [...new Set(questions.map((question) => question.topic))];
  /** The last answer to each question of the person. */
  const answers = new Map(
    history.flatMap((entry) =>
      entry.type === "ready" && entry.side === "player" ? [[entry.question, entry.answer] as const] : [],
    ),
  );
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = places.current[topic] ?? 0;
  }, [topic, places]);

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[680px] flex-col land:contents">
      <Choices
        isInChat
        label={t("ready.topic")}
        options={topics.map((value) => ({ value, text: t(`topic.${value}`) }))}
        value={topic}
        onChange={onTopic}
      />
      {/* The same height for all, so the topics don't move under the mouse. It only shrinks on a low screen. */}
      <ul
        ref={list}
        aria-label={t("ready.questions")}
        className="-mx-1.5 mt-1.5 grid h-[36cqh] min-h-0 content-start gap-1.5 overflow-y-auto overscroll-contain p-1.5 small:mt-0 small:h-[45cqh] land:order-2 land:col-span-2 land:grid-cols-2"
        onScroll={({ currentTarget }) => onPlace(currentTarget.scrollTop)}
      >
        {questions
          .filter((question) => question.topic === topic)
          .map(({ code }) => {
            const answer = answers.get(code);
            return (
              <li key={code} className="grid">
                <SendButton
                  look="list"
                  isBlocked={isBlocked}
                  className="flex items-center justify-between gap-3"
                  onClick={once(() => onAsk(code))}
                >
                  <span className="min-w-0">{questionText(code, language)}</span>{" "}
                  {answer !== undefined && (
                    <span className="flex-none rounded-[5px] bg-mist px-2 py-0.5 text-sm text-ink">
                      <span className="sr-only">{t("ready.asked")}</span>{" "}
                      {t(answer === null ? "ready.noAnswer" : `action.${answer}`)}
                    </span>
                  )}
                </SendButton>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
