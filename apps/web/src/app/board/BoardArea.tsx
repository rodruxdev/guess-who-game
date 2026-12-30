import { Component, lazy, type ReactNode, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ErrorKey } from "../refusals";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Notice";
import { BoardLoading } from "./BoardLoading";
import type { GameBoardProps } from "./GameBoard";

/* The scene is large, so the text of the first screen never waits for it. */
const GameBoard = lazy(() => import("./GameBoard"));

interface BoundaryProps {
  fallback: ReactNode;
  onFail: () => void;
  children: ReactNode;
}

class BoardBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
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
  /** By the chat, on a small screen. */
  isCovered: boolean;
  /** A line over the board. */
  notice: ErrorKey | null;
}

/** One board for every screen, so the camera travels instead of starting again. */
export function BoardArea({ className, isCovered, notice, ...props }: Props) {
  const { t } = useTranslation();
  const [isReady, setReady] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  // Before and after a game the board is only decoration, but not its button to reload.
  const isDecoration = !hasFailed && (props.view === null || props.view.phase === "ended");
  return (
    <section
      aria-label={t("board.region")}
      aria-hidden={isDecoration && props.view === null}
      inert={isDecoration || isCovered}
      className={`relative min-h-0 min-w-0 overflow-hidden bg-sky ${className}`}
    >
      <BoardBoundary fallback={<BoardFailed />} onFail={() => setFailed(true)}>
        <Suspense fallback={null}>
          <GameBoard {...props} onReady={() => setReady(true)} />
        </Suspense>
        {!isReady && <BoardLoading />}
      </BoardBoundary>
      {notice && <Notice text={notice} className="absolute inset-x-3 top-3 mx-auto w-fit" />}
    </section>
  );
}
