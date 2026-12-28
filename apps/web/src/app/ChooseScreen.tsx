import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { Character } from "@whox-that/core/characters";
import { Button } from "./ui/Button";
import { Portrait } from "./ui/Portrait";

interface Props {
  characters: readonly Character[];
  picked: string | null;
  hasFailed: boolean;
  onPick: (id: string) => void;
  onConfirm: (id: string) => void;
  onRetry: () => void;
  onHome: () => void;
}

export function ChooseScreen({ characters, picked, hasFailed, onPick, onConfirm, onRetry, onHome }: Props) {
  const { t } = useTranslation();
  const reasonId = useId();
  const character = characters.find(({ id }) => id === picked);
  const pickRandom = () => {
    const others = characters.filter(({ id }) => id !== picked);
    const chosen = others[Math.floor(Math.random() * others.length)];
    if (chosen) onPick(chosen.id);
  };

  return (
    <main className="flex min-h-0 flex-col gap-6 overflow-y-auto px-10 py-5 max-[1000px]:px-6 small:gap-3 small:px-4 small:pt-3 small:pb-[max(12px,env(safe-area-inset-bottom))] land:justify-between land:gap-1.5 land:pt-1.5">
      <Button look="quiet" className="self-start small:order-last small:self-center" onClick={onHome}>
        {t("action.home")}
      </Button>
      <div className="mt-auto small:mt-0">
        <h1 tabIndex={-1} className="text-3xl small:text-xl">
          {t("choose.title")}
        </h1>
        <p className="mt-2 text-lg text-muted small:mt-0.5 small:text-base">{t("choose.help")}</p>
      </div>

      {hasFailed ? (
        <div role="alert" className="mb-auto grid justify-items-start gap-4">
          <div>
            <p className="font-semibold text-error">{t("choose.failedTitle")}</p>
            <p>{t("choose.failedText")}</p>
          </div>
          <Button look="primary" onClick={onRetry}>
            {t("action.retry")}
          </Button>
        </div>
      ) : characters.length === 0 ? (
        <p role="status" className="mb-auto">
          {t("choose.loading")}
        </p>
      ) : (
        <>
          <div aria-live="polite" className="flex min-h-32 items-center gap-5 small:min-h-14 small:gap-3">
            {character ? (
              <>
                <Portrait character={character} className="h-32 w-25 text-5xl small:h-14 small:w-12 small:text-2xl" />
                <p className="min-w-0">
                  <span className="block text-[15px] text-muted">{t("choose.yourPick")}</span>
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
          <div className="mb-auto grid gap-3 small:mb-0 small:grid-cols-[auto_1fr] land:grid-cols-1 land:gap-2">
            <Button look="outline" onClick={pickRandom}>
              {t("choose.random")}
            </Button>
            <Button
              look="primary"
              className="min-h-12 text-lg small:text-base"
              disabled={!character}
              aria-describedby={character ? undefined : reasonId}
              onClick={() => character && onConfirm(character.id)}
            >
              {t("choose.confirm")}
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
