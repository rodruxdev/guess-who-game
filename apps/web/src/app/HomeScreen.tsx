import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { TRANSLATIONS } from "../i18n";
import { SYMBOL_AUTHOR, usesSymbolFiles } from "../scene/light";
import { type Language, LANGUAGES } from "@whox-that/core/shared";
import { APP_TITLE } from "./title";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

interface Props {
  language: Language;
  canResume: boolean;
  onLanguage: (language: Language) => void;
  onStart: () => void;
  onResume: () => void;
}

type Open = "friend" | "code" | "signIn" | "replace" | null;

export function HomeScreen({ language, canResume, onLanguage, onStart, onResume }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Open>(null);
  const [code, setCode] = useState("");
  const noteId = useId();
  const continueId = useId();
  const codeId = useId();
  const close = () => setOpen(null);
  const join = (event: FormEvent) => {
    event.preventDefault();
    setOpen("code");
  };

  return (
    <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-10 pt-5 pb-6 max-[1000px]:px-6 small:overflow-visible small:px-5 small:pt-3 small:pb-4 land:overflow-y-auto">
      <header className="flex items-center justify-between gap-4">
        <div role="group" aria-label={t("languageGroup")} className="-ml-3 flex">
          {LANGUAGES.map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              // Starts with the text that is shown, so saying it also works with voice control.
              aria-label={`${option}, ${TRANSLATIONS[option].languageName}`}
              aria-pressed={option === language}
              onClick={() => onLanguage(option)}
              className="min-h-11 min-w-11 border-b-3 border-transparent text-muted uppercase hover:text-ink aria-pressed:border-orange aria-pressed:text-ink"
            >
              {option}
            </button>
          ))}
        </div>
        <Button look="outline" onClick={() => setOpen("signIn")}>
          {t("home.signIn")}
        </Button>
      </header>

      <main className="my-auto grid gap-7 small:gap-5">
        <div className="isolate">
          <h1
            tabIndex={-1}
            className="relative mr-3 mb-7 w-fit rounded-lg border-4 border-blue bg-paper px-6 py-4 text-[clamp(34px,3.2vw,48px)] whitespace-nowrap leading-none before:absolute before:inset-0 before:-z-10 before:translate-x-4 before:translate-y-4 before:rounded-lg before:border-4 before:border-orange small:mb-6 small:px-4 small:py-2.5 small:text-4xl"
          >
            {APP_TITLE}
          </h1>
          <p className="max-w-[40ch] text-lg">{t("home.pitch")}</p>
        </div>

        <div className="grid gap-3">
          {canResume && (
            <div className="grid gap-1.5">
              <Button look="primary" className="min-h-14 text-xl" aria-describedby={continueId} onClick={onResume}>
                {t("home.continue")}
              </Button>
              <p id={continueId} className="text-[15px] text-muted">
                {t("home.continueNote")}
              </p>
            </div>
          )}
          <Button
            // A new game replaces the unfinished one, so continuing it is the main action.
            look={canResume ? "outline" : "primary"}
            className={canResume ? "min-h-12 text-lg" : "min-h-14 text-xl"}
            aria-describedby={noteId}
            onClick={() => (canResume ? setOpen("replace") : onStart())}
          >
            {t("home.playAi")}
          </Button>
          <p id={noteId} className="mb-2 text-[15px] text-muted">
            {t("home.playAiNote")}
          </p>
          <Button look="outline" className="min-h-12 text-lg" onClick={() => setOpen("friend")}>
            {t("home.friend")}
          </Button>
          <form onSubmit={join} className="mt-1">
            <label htmlFor={codeId} className="mb-1.5 block text-[15px] text-muted">
              {t("home.codeLabel")}
            </label>
            <div className="flex gap-2">
              <input
                id={codeId}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder={t("home.codePlaceholder")}
                maxLength={8}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="min-h-12 w-full min-w-0 rounded-md border-2 border-edge bg-white px-3.5 placeholder:text-hint"
              />
              <Button look="outline" type="submit" className="flex-none">
                {t("home.join")}
              </Button>
            </div>
          </form>
        </div>
      </main>

      <footer className="text-[13px] leading-snug text-muted">
        <p>{t("home.footer")}</p>
        {usesSymbolFiles && (
          <p className="mt-1 text-[10px]">
            {t("home.symbols")}{" "}
            <a className="underline" href={SYMBOL_AUTHOR.url} target="_blank" rel="noreferrer">
              {t("home.symbolsAuthor", { name: SYMBOL_AUTHOR.name })}
            </a>
          </p>
        )}
      </footer>

      {open === "replace" && (
        <Dialog
          title={t("replace.title")}
          onClose={close}
          actions={
            <>
              <Button look="primary" onClick={close}>
                {t("action.cancel")}
              </Button>
              <Button look="outline" onClick={onStart}>
                {t("replace.confirm")}
              </Button>
            </>
          }
        >
          <p>{t("replace.text")}</p>
        </Dialog>
      )}
      {open !== null && open !== "replace" && (
        <Dialog
          title={t("soon.title")}
          onClose={close}
          actions={
            <Button look="primary" onClick={close}>
              {t("action.close")}
            </Button>
          }
        >
          <p>{t(`soon.${open}`)}</p>
        </Dialog>
      )}
    </div>
  );
}
