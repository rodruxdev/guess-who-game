import { type FormEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { signInByEmailSchema } from "@whox-that/core/protocol";
import type { GameSession, Me, Provider } from "../session";
import { useLanguage } from "./friend";
import { ADULT_AGE, DAILY_AI_GAMES, LINK_MINUTES } from "./numbers";
import { PageLink } from "./PageLink";
import { type ErrorKey, refusalKey } from "./refusals";
import { COME_BACK_TO, type whyNotSignedIn } from "./signInReturn";
import { once } from "./stepActions";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";
import { SendButton } from "./ui/SendButton";

const PROVIDERS: readonly Provider[] = ["google", "github"];
const isEmail = (text: string): boolean => signInByEmailSchema.shape.email.safeParse(text).success;

type WhyNot = ReturnType<typeof whyNotSignedIn>;

interface Props {
  session: Pick<GameSession, "askForLink" | "signInWith">;
  /** The ones that the server has. */
  ways: Me["signIn"];
  /** Why the last try failed, if the person comes back from it. */
  whyNot: WhyNot | null;
  onClose: () => void;
}

/** Asks for the email, sends a link there, and then says where it is. The email stays only here. */
export function SignInDialog({ session, ways, whyNot, onClose }: Props) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [email, setEmail] = useState("");
  const [isWrong, setWrong] = useState(false);
  const [sent, setSent] = useState<{ to: string; isRepeated: boolean } | null>(null);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<ErrorKey | WhyNot | "signIn.notSent" | null>(whyNot);
  const field = useRef<HTMLInputElement>(null);
  const formId = useId();
  const errorId = useId();
  const sentId = useId();

  const sendTo = async (to: string) => {
    setSending(true);
    setError(null);
    setSent((last) => last && { ...last, isRepeated: false });
    const answer = await session.askForLink(to, language, COME_BACK_TO);
    setSending(false);
    if (answer.ok) setSent((last) => ({ to, isRepeated: last !== null }));
    else setError(answer.code === "server_error" ? "signIn.notSent" : refusalKey(answer));
  };
  const trySend = (event: FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    setWrong(!isEmail(email));
    if (isEmail(email)) void sendTo(email);
    else field.current?.focus();
  };
  const goTo = async (provider: Provider) => {
    setSending(true);
    setError(null);
    const answer = await session.signInWith(provider, COME_BACK_TO);
    // The button waits until the browser leaves this page.
    if (answer.ok) return location.assign(answer.value.url);
    setSending(false);
    setError(refusalKey(answer));
  };

  // Another key, so it is a new dialog: a screen reader reads its title, and the focus goes inside again.
  if (sent) {
    return (
      <Dialog
        key="sent"
        title={t("signIn.sentTitle")}
        onClose={onClose}
        actions={
          <>
            <Button look="primary" aria-describedby={sentId} onClick={once(onClose)}>
              {t("action.close")}
            </Button>
            <SendButton look="outline" isBlocked={isSending} onClick={once(() => void sendTo(sent.to))}>
              {t("signIn.again")}
            </SendButton>
            <Button look="outline" onClick={() => setSent(null)}>
              {t("signIn.otherEmail")}
            </Button>
          </>
        }
      >
        <div id={sentId} className="grid gap-3">
          <p className="font-semibold">{t("signIn.sent", { email: sent.to })}</p>
          <p>{t("signIn.works", { minutes: LINK_MINUTES })}</p>
          <p>{t("signIn.sameBrowser")}</p>
        </div>
        <div>
          <p role="status">{sent.isRepeated && t("signIn.sentAgain")}</p>
          <p role="alert" className="text-error">
            {error && t(error)}
          </p>
        </div>
      </Dialog>
    );
  }

  const hasEmail = ways.includes("email");
  return (
    <Dialog
      key="form"
      title={t("home.signIn")}
      onClose={onClose}
      actions={
        <>
          <Button look="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          {hasEmail && (
            <SendButton look="primary" type="submit" form={formId} isBlocked={isSending}>
              {t("signIn.send")}
            </SendButton>
          )}
        </>
      }
    >
      <p>{t("signIn.why", { count: DAILY_AI_GAMES })}</p>
      {hasEmail && (
        <form id={formId} noValidate onSubmit={trySend}>
          <Field
            ref={field}
            type="email"
            autoComplete="email"
            label={t("signIn.email")}
            error={isWrong ? t("signIn.badEmail") : null}
            describedBy={error ? errorId : undefined}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setWrong(false);
            }}
          />
        </form>
      )}
      <p id={errorId} role="alert" className="font-semibold text-error empty:hidden">
        {error && t(error)}
      </p>
      {PROVIDERS.filter((provider) => ways.includes(provider)).map((provider) => (
        <SendButton key={provider} look="outline" isBlocked={isSending} onClick={once(() => void goTo(provider))}>
          {t(`signIn.${provider}`)}
        </SendButton>
      ))}
      <div className="grid gap-1 text-[15px] text-muted">
        <p>{t("signIn.private")}</p>
        <p>{t("aboutAi.parents", { age: ADULT_AGE })}</p>
        <p className="flex flex-wrap gap-x-4">
          <PageLink page="privacy" isNewTab />
          <PageLink page="parents" isNewTab />
        </p>
      </div>
    </Dialog>
  );
}
