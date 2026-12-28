import { type ReactNode, useEffect, useRef } from "react";
import type { Language } from "@whox-that/core/shared";
import { Button } from "./ui/Button";

interface Props {
  language: Language;
  title: string;
  button: string;
  onClick: () => void;
  children: ReactNode;
}

/** A whole page with one message and one way on, for when the game can't be shown. */
export function MessagePage({ language, title, button, onClick, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main
      lang={language}
      className="grid min-h-dvh place-content-center justify-items-center gap-6 bg-paper p-6 text-center"
    >
      <h1 ref={heading} tabIndex={-1} className="text-3xl small:text-xl">
        {title}
      </h1>
      <div className="grid max-w-[60ch] gap-2">{children}</div>
      <Button look="primary" className="min-h-12" onClick={onClick}>
        {button}
      </Button>
    </main>
  );
}
