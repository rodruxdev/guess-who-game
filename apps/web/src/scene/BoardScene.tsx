import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CardList } from "./flat/CardList";
import { FallbackBoard } from "./flat/FallbackBoard";
import { gridFor } from "./engine/layout";
import { hasWebGL } from "./engine/quality";
import type { BoardSceneProps, UnavailableReason } from "./types";
import { useDealtCards } from "./useDealtCards";
import "./scene.css";

/* Three.js and the scene stay out of the first download. */
const loadScene = () => import("./engine/SceneCanvas");
const SceneCanvas = lazy(loadScene);

const RESTORE_LIMIT_MS = 4000;
const NONE: ReadonlySet<number> = new Set();

class SceneBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Both boards on the painted terrace. It fills its container and needs a sized parent. */
export function BoardScene({ cards: given, clickable: usable, ...others }: BoardSceneProps) {
  const { cards, isDealing } = useDealtCards(given, others.reducedMotion);
  /* a click would be for somebody who is leaving */
  const props = { ...others, cards, clickable: isDealing ? NONE : usable };
  const {
    rivalCards,
    clickable,
    onToggleCard,
    highlighted,
    turn,
    view,
    layout,
    reducedMotion,
    strings,
    onReady,
    onUnavailable,
    quality,
  } = props;
  const { top = 0, right = 0, bottom = 0, left = 0 } = props.insets ?? {};
  const [unavailable, setUnavailable] = useState<UnavailableReason | null>(() =>
    hasWebGL() ? null : "no-webgl",
  );
  const [lost, setLost] = useState(false);
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState<number | null>(null);

  const callbacks = useRef({ onReady, onUnavailable });
  useEffect(() => {
    callbacks.current = { onReady, onUnavailable };
  });

  useEffect(() => {
    if (unavailable) callbacks.current.onUnavailable?.(unavailable);
  }, [unavailable]);

  const isUsable = ready || unavailable !== null;
  useEffect(() => {
    if (isUsable) callbacks.current.onReady?.();
  }, [isUsable]);

  /* The browser often gives a lost context back. If it does not, the fallback stays. */
  useEffect(() => {
    if (!lost) return;
    const timer = setTimeout(() => setUnavailable("context-lost"), RESTORE_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [lost]);

  const insets = useMemo(() => ({ top, right, bottom, left }), [top, right, bottom, left]);
  const state = useMemo(
    () => ({
      cards,
      rivalCards,
      clickable,
      highlighted,
      turn,
      view,
      layout,
      reducedMotion,
      insets,
    }),
    [cards, rivalCards, clickable, highlighted, turn, view, layout, reducedMotion, insets],
  );
  const fail = useCallback(() => setUnavailable("error"), []);
  const setReadyOnce = useCallback(() => setReady(true), []);

  const showFallback = unavailable !== null || lost;
  const up = rivalCards.filter((card) => !card.down).length;

  return (
    <div className="gw-scene" data-ready={ready} data-still={reducedMotion}>
      {unavailable === null && (
        <SceneBoundary onError={fail}>
          <Suspense fallback={null}>
            <SceneCanvas
              state={state}
              quality={quality}
              focused={focused}
              onPick={onToggleCard}
              onReady={setReadyOnce}
              onError={fail}
              onContextChange={setLost}
            />
          </Suspense>
        </SceneBoundary>
      )}
      {showFallback ? (
        <FallbackBoard {...props} />
      ) : (
        <>
          <CardList
            visuallyHidden
            cards={cards}
            clickable={clickable}
            onToggleCard={onToggleCard}
            highlighted={highlighted}
            strings={strings}
            cols={gridFor(layout).cols}
            onFocusCard={setFocused}
          />
          <p className="gw-hidden">{strings.rivalBoard(up, rivalCards.length)}</p>
        </>
      )}
    </div>
  );
}
