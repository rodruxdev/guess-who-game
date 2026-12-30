import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Character } from "@whox-that/core/characters";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Portrait } from "./ui/Portrait";
import { SendButton } from "./ui/SendButton";

interface Props {
  /** With one, it only asks to confirm. */
  options: readonly Character[];
  downIds: ReadonlySet<string>;
  /** The player named them in a question instead of asking to guess. */
  fromQuestion: boolean;
  isBlocked: boolean;
  isLost: boolean;
  onGuess: (id: string) => void;
  onClose: () => void;
}

export function GuessDialog(props: Props) {
  const { options, downIds, fromQuestion, isBlocked, isLost, onGuess, onClose } = props;
  const { t } = useTranslation();
  const only = options.length === 1 ? options[0] : undefined;
  const [pickedId, setPickedId] = useState<string | null>(null);
  const picked = only ?? options.find(({ id }) => id === pickedId);

  return (
    <Dialog
      wide={!only}
      title={only ? t("guess.confirmTitle", { name: only.name }) : t("guess.title")}
      isLost={isLost}
      onClose={onClose}
      actions={
        <>
          <Button look="outline" onClick={onClose}>
            {t(fromQuestion ? "guess.keepAsking" : "action.cancel")}
          </Button>
          <SendButton
            look="primary"
            isBlocked={isBlocked}
            className="max-w-full wrap-anywhere"
            disabled={!picked}
            aria-describedby={picked ? undefined : "guess-help"}
            onClick={() => picked && onGuess(picked.id)}
          >
            {picked ? t("action.guessName", { name: picked.name }) : t("action.guess")}
          </SendButton>
        </>
      }
    >
      {only ? (
        <div className="flex items-center gap-4">
          <Portrait character={only} className="h-24 w-20 text-4xl" />
          <p>{t(fromQuestion ? "guess.confirmNamed" : "guess.confirmLast")}</p>
        </div>
      ) : (
        <>
          <p id="guess-help">
            {t(fromQuestion ? "guess.named" : "guess.help")} {!picked && t("guess.pick")}
          </p>
          <div
            role="radiogroup"
            aria-label={t("guess.title")}
            className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 p-1"
          >
            {options.map((character) => (
              <label
                key={character.id}
                className={`relative flex min-h-14 cursor-pointer items-center gap-2 rounded-md border-2 p-1.5 text-[15px] leading-tight has-checked:border-orange has-checked:bg-white has-focus-visible:outline-3 has-focus-visible:outline-blue ${
                  downIds.has(character.id) ? "border-line bg-mist" : "border-edge"
                }`}
              >
                <input
                  type="radio"
                  name="guess"
                  className="sr-only"
                  checked={character.id === pickedId}
                  onChange={() => setPickedId(character.id)}
                />
                <Portrait character={character} className="h-13 w-9.5 text-xl" />
                <span className="min-w-0 wrap-anywhere">
                  {character.name}
                  {downIds.has(character.id) && (
                    <span className="block text-sm text-muted">{t("board.down")}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
