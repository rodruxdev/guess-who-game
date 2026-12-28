export type CameraView = "home" | "choose" | "game";

/** Shape of the player's board: 6x4 on desktop and landscape phones, 4x6 on portrait phones. */
export type BoardLayout = "desktop" | "portrait" | "landscape";

export type Turn = "player" | "rival" | null;

export type SceneQuality = "high" | "low";

export type UnavailableReason = "no-webgl" | "context-lost" | "error";

export interface PlayerCard {
  id: string;
  name: string;
  /** Loaded with anonymous CORS. The card shows the name while it loads and if it fails. */
  pictureUrl: string | null;
  down: boolean;
}

/** The rival's board carries positions only, never who is on them. */
export interface RivalCard {
  down: boolean;
}

/** Text for people who use a screen reader or the keyboard. The caller translates it. */
export interface BoardStrings {
  /** Name of the group of the player's cards. */
  playerBoard: string;
  /** Full label of a card, such as "Marlo, up". */
  cardLabel: (name: string, down: boolean) => string;
  /** Summary of the rival's board, such as "Rival: 20 of 24 cards up". */
  rivalBoard: (up: number, total: number) => string;
  /** Short visible state in the list view. */
  up: string;
  down: string;
}

/** Pixels covered by other controls. The camera frames the boards inside what is left. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface BoardProps {
  /** The player's cards by position: left to right, back row first. */
  cards: readonly PlayerCard[];
  /** The rival's cards by position, as the rival sees them. */
  rivalCards: readonly RivalCard[];
  /** Positions that respond to a click, a tap or a key. */
  clickable: ReadonlySet<number>;
  /** Called with the position. The caller decides what changes. */
  onToggleCard: (position: number) => void;
  /** Card with the orange frame, such as the chosen character. */
  highlighted: number | null;
  /** Whose board has the colored mat: blue for the player, orange for the rival. */
  turn: Turn;
  view: CameraView;
  layout: BoardLayout;
  /** Shows end states: no falls, camera travel, effects or parallax. */
  reducedMotion: boolean;
  strings: BoardStrings;
}

export interface BoardSceneProps extends BoardProps {
  /** The board can be seen and used. Also called when the fallback is shown. */
  onReady?: () => void;
  /** The 3D scene cannot run and the fallback has replaced it. */
  onUnavailable?: (reason: UnavailableReason) => void;
  insets?: Insets;
  /** Read once, when the scene starts. By default it depends on the device. */
  quality?: SceneQuality;
}
