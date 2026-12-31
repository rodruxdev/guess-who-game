import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useGameTexts, useLanguage } from "../friend";
import { FallingTile } from "../ui/icons";
import { type ChatLine, markText, messageText } from "./messageText";

interface Props {
  label: string;
  /** The first line. It isn't a message. */
  intro: string | null;
  messages: readonly ChatLine[];
  isTyping: boolean;
  /** What goes next to a message. */
  noteFor?: (messageId: string) => ReactNode;
}

const NEAR_THE_END_PX = 48;

export function MessageList({ label, intro, messages, isTyping, noteFor }: Props) {
  const t = useGameTexts();
  const language = useLanguage();
  const list = useRef<HTMLDivElement>(null);
  /** Someone reading older messages is not moved. */
  const followsEnd = useRef(true);
  const height = useRef(0);

  const toEnd = () => {
    if (followsEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  };
  useLayoutEffect(toEnd, [messages.length, isTyping]);
  useEffect(() => {
    if (!list.current || typeof ResizeObserver === "undefined") return;
    // The on-screen keyboard and longer controls make the list shorter.
    const observer = new ResizeObserver(() => {
      height.current = list.current?.clientHeight ?? 0;
      toEnd();
    });
    observer.observe(list.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={list}
      role="log"
      aria-label={label}
      aria-live="polite"
      tabIndex={0}
      onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
        // With another height, the browser moved it and not the person, such as after turning the phone.
        if (clientHeight !== height.current) return;
        followsEnd.current = scrollHeight - scrollTop - clientHeight < NEAR_THE_END_PX;
      }}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pt-3 pb-2 -outline-offset-3 small:px-4"
    >
      <div className="mx-auto mt-auto flex w-full max-w-[680px] flex-col">
        {intro && <p className="self-center px-4 text-center text-sm text-muted">{intro}</p>}
        {messages.map((message, index) => {
          const { role } = message;
          if (role === "system") {
            return (
              <p key={message.id} className="mt-3 self-center px-4 text-center text-sm text-muted">
                {messageText(t, language, message)}
              </p>
            );
          }
          return (
            <Bubble
              key={message.id}
              isMine={role === "player"}
              isFirst={messages[index - 1]?.role !== role}
              isLast={messages[index + 1]?.role !== role && !(isTyping && !messages[index + 1])}
              text={messageText(t, language, message)}
              mark={markText(t, message)}
              note={noteFor?.(message.id)}
            />
          );
        })}
        {isTyping && (
          <div className="mt-3 flex items-end gap-2">
            <Avatar />
            <div className="flex h-10 items-center gap-1.5 rounded-lg rounded-bl-[2px] bg-mist px-4">
              <span className="sr-only">{t("game.typing")}</span>
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  aria-hidden="true"
                  style={{ animationDelay: `${delay}ms` }}
                  className="size-2 animate-dot rounded-full bg-muted"
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const Avatar = () => (
  <span className="grid size-9 flex-none place-items-center rounded-md bg-orange text-ink">
    <FallingTile className="size-6" />
  </span>
);

interface BubbleProps {
  isMine: boolean;
  isFirst: boolean;
  isLast: boolean;
  text: string;
  /** Under the text, and read with it. */
  mark: string | null;
  note: ReactNode;
}

function Bubble({ isMine, isFirst, isLast, text, mark, note }: BubbleProps) {
  const t = useGameTexts();
  const gap = isFirst ? "mt-3" : "mt-[3px]";
  return (
    <div
      className={`flex items-end gap-2 ${gap} ${note ? "max-w-full" : "max-w-[85%]"} ${isMine ? "self-end" : "self-start"}`}
    >
      {!isMine && (isLast ? <Avatar /> : <span className="w-9 flex-none" />)}
      <div
        className={`min-w-0 rounded-lg px-3.5 py-2 leading-snug wrap-anywhere whitespace-pre-wrap ${
          isMine ? "rounded-br-[2px] bg-blue text-white" : "rounded-bl-[2px] bg-mist"
        }`}
      >
        <span className="sr-only">{t(isMine ? "game.you" : "game.rival")}: </span>
        <span>{text}</span>
        {mark && <span className="mt-1 block border-t border-white/50 pt-1 text-sm">{mark}</span>}
      </div>
      {/* A screen reader finds it, but doesn't read it with each new message. */}
      {note && (
        <span aria-live="off" className="flex flex-none">
          {note}
        </span>
      )}
    </div>
  );
}
