import { useEffect, useId, useRef } from "react";
import type { Character } from "@whox-that/core/characters";
import type { RoomMessage } from "@whox-that/core/protocol";
import { useGameTexts } from "./friend";
import type { ErrorKey } from "./refusals";
import { RoomSettings } from "./RoomSettings";
import type { FriendNews } from "./shown";
import { StartGame } from "./StartGame";
import { Button } from "./ui/Button";
import { Portrait } from "./ui/Portrait";
import { SendButton } from "./ui/SendButton";

interface Props {
  characters: readonly Character[];
  picked: string | null;
  /** The server already has the choice. Only with a friend, because a rival starts at once. */
  hasChosen: boolean;
  /** Null in a game against a rival. */
  room: RoomMessage | null;
  news: FriendNews | undefined;
  /** Nothing can be sent now. */
  isBlocked: boolean;
  /** Something is on its way. */
  isSending: boolean;
  error: ErrorKey | null;
  onPick: (id: string) => void;
  onConfirm: (id: string) => void;
  onStart: () => void;
  onHome: () => void;
}

export function ChooseScreen(props: Props) {
  const { characters, picked, hasChosen, room, news, isBlocked, isSending, error } = props;
  const { onPick, onConfirm, onStart, onHome } = props;
  const t = useGameTexts();
  const reasonId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The buttons to choose are gone, and maybe the focus with them.
    if (hasChosen && document.activeElement === document.body) title.current?.focus();
  }, [hasChosen]);
  const character = characters.find(({ id }) => id === picked);
  const pickRandom = () => {
    const others = characters.filter(({ id }) => id !== picked);
    const chosen = others[Math.floor(Math.random() * others.length)];
    if (chosen) onPick(chosen.id);
  };

  return (
    <main className="flex min-h-0 flex-col gap-6 overflow-y-auto px-10 py-5 max-[1000px]:px-6 small:gap-3 small:px-4 small:pt-3 small:pb-[max(12px,env(safe-area-inset-bottom))] land:justify-between land:gap-1.5 land:pt-1.5">
      <SendButton
        look="quiet"
        className="self-start small:order-last small:self-center"
        isBlocked={room !== null && isSending}
        onClick={onHome}
      >
        {t(room ? "room.leave" : "action.home")}
      </SendButton>
      <div className="mt-auto small:mt-0">
        <h1 ref={title} tabIndex={-1} className="text-3xl small:text-xl land:text-base">
          {t(hasChosen ? "game.yourCharacter" : "choose.title")}
        </h1>
        {!hasChosen && (
          <p className="mt-2 text-lg wrap-anywhere text-muted small:mt-0.5 small:text-base land:leading-tight">{t("choose.help")}</p>
        )}
      </div>
      {room && <RoomSettings settings={room.settings} />}

      <div aria-live="polite" className="flex min-h-32 flex-none items-center gap-5 small:min-h-14 small:gap-3 land:leading-tight">
        {character ? (
          <>
            <Portrait character={character} className="h-32 w-25 text-5xl small:h-14 small:w-12 small:text-2xl" />
            <p className="min-w-0">
              {!hasChosen && <span className="block text-[15px] text-muted">{t("choose.yourPick")}</span>}
              <span className="block text-2xl leading-tight font-semibold wrap-anywhere small:text-lg">
                {character.name}
              </span>
            </p>
          </>
        ) : (
          <div>
            <p className="font-semibold">{t("choose.none")}</p>
            <p id={reasonId}>{t("choose.reason")}</p>
          </div>
        )}
      </div>
      <div className="mb-auto grid gap-3 small:mb-0 land:gap-2">
        {!hasChosen && (
          <div className="grid gap-3 small:grid-cols-[auto_1fr] land:grid-cols-1 land:gap-2">
            <Button look="outline" onClick={pickRandom}>
              {t("choose.random")}
            </Button>
            <SendButton
              look="primary"
              isBlocked={isBlocked}
              className="min-h-12 text-lg small:text-base"
              disabled={!character}
              aria-describedby={character ? undefined : reasonId}
              onClick={() => character && onConfirm(character.id)}
            >
              {t("choose.confirm")}
            </SendButton>
          </div>
        )}
        {room?.rival && (
          <StartGame
            room={{ ...room, rival: room.rival }}
            news={news}
            hasChosen={hasChosen}
            isBlocked={isBlocked}
            onStart={onStart}
          />
        )}
        {error && (
          <p role="alert" className="text-error">
            {t(error)}
          </p>
        )}
      </div>
    </main>
  );
}
