import { Component, lazy, type ReactNode, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { BoardLoading } from "./BoardLoading";
import type { GameBoardProps } from "./GameBoard";

/* The scene is large, so the text of the first screen never waits for it. */
const GameBoard = lazy(() => import("./GameBoard"));

class BoardBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function BoardFailed() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="grid h-full place-content-center justify-items-center gap-4 p-6 text-center">
      <p>{t("board.failed")}</p>
      <Button look="blue" onClick={() => location.reload()}>
        {t("board.reload")}
      </Button>
    </div>
  );
}

interface Props extends GameBoardProps {
  className: string;
  /** Something covers the board, or it is only decoration. */
  isInert: boolean;
}

/** One board for every screen, so the camera travels instead of starting again. */
export function BoardArea({ className, isInert, ...props }: Props) {
  const { t } = useTranslation();
  const [isReady, setReady] = useState(false);
  return (
    <section
      aria-label={t("board.region")}
      aria-hidden={props.view === null}
      inert={isInert}
      className={`relative min-h-0 min-w-0 overflow-hidden bg-sky ${className}`}
    >
      <BoardBoundary fallback={<BoardFailed />}>
        <Suspense fallback={null}>
          <GameBoard {...props} onReady={() => setReady(true)} />
        </Suspense>
        {!isReady && <BoardLoading />}
      </BoardBoundary>
    </section>
  );
}
