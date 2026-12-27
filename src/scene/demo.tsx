/* eslint-disable react-refresh/only-export-components -- this is the entry file of a page */
/**
 * Development page for the board scene. Query options:
 *   view=home|choose|game   layout=desktop|portrait|landscape   turn=player|rival
 *   down=1,5   rdown=0,7   highlight=3   reduced=1   quality=high|low
 *   fallback=1 (CSS board)   list=1 (list view)   panel=0 (no side panel)
 *   insets=62,8,74,8 (top, right, bottom, left)
 *   pictures=<url>,<url> (encoded links, for a manual test)
 */
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BoardScene, CardList, FallbackBoard, pickLayout } from "./index";
import type { BoardLayout, BoardSceneProps, CameraView, SceneQuality, Turn } from "./index";

const NAMES =
  "Marlo,Odile Fenn,Benno,Pilar Quist,Tavi,Greta Oldwick,Ruben,Ines,Casimir the Baker,Lotte,Dario Vell,Sunniva,Otto,Noor,Captain Fitch,Wren,Alba,Pim,Soren,Mireille Dax,Juno,Biscuit,Pebble,Old Miller Moss".split(
    ",",
  );
const query = new URLSearchParams(location.search);
const positions = (key: string) =>
  new Set((query.get(key) ?? "").split(",").filter(Boolean).map(Number));
const [top = 0, right = 0, bottom = 0, left = 0] = (query.get("insets") ?? "")
  .split(",")
  .map(Number);
const insets = { top, right, bottom, left };
const pictures = (query.get("pictures") ?? "").split(",").filter(Boolean);
const strings: BoardSceneProps["strings"] = {
  playerBoard: "Your cards",
  cardLabel: (name, down) => `${name}, ${down ? "down" : "up"}`,
  rivalBoard: (up, total) => `Rival: ${up} of ${total} cards up`,
  up: "Up",
  down: "Down",
};
const VIEWS: CameraView[] = ["home", "choose", "game"];
const ALL = new Set(NAMES.map((_, i) => i));

function useWindowSize() {
  const [size, setSize] = useState({ width: innerWidth, height: innerHeight });
  useEffect(() => {
    const read = () => setSize({ width: innerWidth, height: innerHeight });
    addEventListener("resize", read);
    return () => removeEventListener("resize", read);
  }, []);
  return size;
}

function Demo() {
  const { width, height } = useWindowSize();
  const [view, setView] = useState((query.get("view") as CameraView | null) ?? "game");
  const [turn, setTurn] = useState<Turn>((query.get("turn") as Turn) ?? "player");
  const [down, setDown] = useState(() => positions("down"));
  const [rivalDown, setRivalDown] = useState(() => positions("rdown"));
  const [chosen, setChosen] = useState(() => Number(query.get("highlight") ?? 9));
  const [mounted, setMounted] = useState(true);
  const panel = width > 1000 && query.get("panel") !== "0";
  const stageWidth = width - (panel ? 440 : 0);
  const cards = useMemo(
    () =>
      NAMES.map((name, i) => ({
        id: String(i),
        name,
        pictureUrl: pictures[i] ?? null,
        down: down.has(i),
      })),
    [down],
  );
  const rivalCards = useMemo(() => NAMES.map((_, i) => ({ down: rivalDown.has(i) })), [rivalDown]);
  const props: BoardSceneProps = {
    cards,
    rivalCards,
    clickable: view === "home" ? new Set() : ALL,
    onToggleCard(position) {
      if (view === "choose") setChosen(position);
      else
        setDown((before) => {
          const next = new Set(before);
          if (!next.delete(position)) next.add(position);
          return next;
        });
    },
    highlighted: view === "choose" ? chosen : null,
    turn: view === "game" ? turn : null,
    view,
    layout: (query.get("layout") as BoardLayout | null) ?? pickLayout(stageWidth, height),
    reducedMotion: query.has("reduced") || matchMedia("(prefers-reduced-motion: reduce)").matches,
    strings,
    insets,
    quality: (query.get("quality") as SceneQuality | null) ?? undefined,
    onReady: () => {
      document.body.dataset.ready ??= String(Math.round(performance.now()));
    },
    onUnavailable: (reason) => {
      document.body.dataset.unavailable = reason;
    },
  };
  return (
    <div style={{ display: "flex", height: "100dvh", background: "#fdfbf8" }}>
      <div style={{ width: stageWidth, height: "100%", position: "relative", overflow: "auto" }}>
        {!mounted ? null : query.has("list") ? (
          <CardList {...props} />
        ) : query.has("fallback") ? (
          <FallbackBoard {...props} />
        ) : (
          <BoardScene {...props} />
        )}
      </div>
      {panel && (
        <div style={{ padding: 24, font: "16px system-ui", display: "grid", gap: 8, alignContent: "start" }}>
          <strong>Scene demo</strong>
          {VIEWS.map((v) => (
            <button key={v} data-view={v} onClick={() => setView(v)}>
              {v}
            </button>
          ))}
          <button onClick={() => setTurn(turn === "player" ? "rival" : "player")}>
            Turn: {turn}
          </button>
          <button
            onClick={() =>
              setRivalDown((before) => (before.size ? new Set() : new Set([1, 4, 9, 14, 17, 20])))
            }
          >
            Move the rival's cards
          </button>
          <button onClick={() => setMounted(!mounted)}>{mounted ? "Unmount" : "Mount"}</button>
        </div>
      )}
    </div>
  );
}

const root = document.getElementById("root");
document.body.style.margin = "0";
if (root)
  createRoot(root).render(
    <StrictMode>
      <Demo />
    </StrictMode>,
  );
