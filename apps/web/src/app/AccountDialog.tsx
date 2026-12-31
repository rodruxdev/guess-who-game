import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameSession, Me } from "../session";
import { type ErrorKey, refusalKey } from "./refusals";
import { once } from "./stepActions";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { SendButton } from "./ui/SendButton";

interface Props {
  session: Pick<GameSession, "signOut" | "deleteAccount">;
  account: Pick<Me, "aiGamesLeft" | "totals">;
  /** After it, the person is a guest. */
  onEnd: (how: "signedOut" | "deleted") => void;
  onClose: () => void;
}

/** What an account has, and the two ways to end it here: signing out, and deleting it. */
export function AccountDialog({ session, account: { aiGamesLeft, totals }, onEnd, onClose }: Props) {
  const { t } = useTranslation();
  const [isDeleting, setDeleting] = useState(false);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);

  const end = async (how: "signedOut" | "deleted") => {
    setSending(true);
    setError(null);
    const answer = await (how === "deleted" ? session.deleteAccount() : session.signOut());
    setSending(false);
    if (answer.ok) onEnd(how);
    else setError(refusalKey(answer));
  };
  const alert = (
    <p role="alert" className="text-error empty:hidden">
      {error && t(error)}
    </p>
  );
  const askToDelete = (isOpen: boolean) => {
    setError(null);
    setDeleting(isOpen);
  };

  return (
    <>
      <Dialog
        title={t("account.yours")}
        onClose={onClose}
        actions={
          <>
            <Button look="primary" onClick={onClose}>
              {t("action.close")}
            </Button>
            <SendButton look="outline" isBlocked={isSending} onClick={once(() => void end("signedOut"))}>
              {t("account.signOut")}
            </SendButton>
          </>
        }
      >
        <p>{t("account.aiLeft", { count: aiGamesLeft })}</p>
        {totals ? <Totals totals={totals} /> : <p>{t("account.noTotals")}</p>}
        <p className="text-[15px] text-muted">{t("account.ifSignedOut")}</p>
        {!isDeleting && alert}
        {/* Not next to the other buttons. On a small screen, it also lets the keyboard scroll the text. */}
        <Button
          look="quiet"
          data-more
          className="-ml-1 justify-self-start text-left text-[15px]"
          onClick={() => askToDelete(true)}
        >
          {t("account.delete")}
        </Button>
      </Dialog>
      {isDeleting && (
        <Dialog
          title={t("account.deleteTitle")}
          onClose={() => askToDelete(false)}
          actions={
            <>
              <Button look="primary" onClick={() => askToDelete(false)}>
                {t("account.keep")}
              </Button>
              <SendButton look="outline" isBlocked={isSending} onClick={once(() => void end("deleted"))}>
                {t("account.delete")}
              </SendButton>
            </>
          }
        >
          <p>{t("account.deleteText")}</p>
          {alert}
        </Dialog>
      )}
    </>
  );
}

const RESULTS = ["wins", "losses", "draws"] as const;

/** How the finished games ended, against each kind of rival. */
function Totals({ totals }: { totals: NonNullable<Me["totals"]> }) {
  const { t } = useTranslation();
  const rows = [
    ["simple", t("game.rivals.simple")],
    ["ai", t("game.rivals.ai")],
    ["friend", t("account.friends")],
  ] as const;
  return (
    <table className="w-full border-collapse wrap-normal">
      <caption className="pb-1 text-left text-[15px] text-muted">{t("account.results")}</caption>
      <thead>
        <tr className="border-b-2 border-edge text-[13px] sm:text-[15px]">
          <th scope="col" className="py-1.5 land:py-0.5 pr-1 text-left font-semibold">
            {t("game.rival")}
          </th>
          {RESULTS.map((result) => (
            <th key={result} scope="col" className="py-1.5 land:py-0.5 pl-1.5 text-right font-semibold">
              {t(`account.${result}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([kind, name]) => (
          <tr key={kind} className="border-b border-line">
            <th scope="row" className="py-1.5 land:py-0.5 pr-1 text-left font-medium">
              {name}
            </th>
            {RESULTS.map((result) => (
              <td key={result} className="py-1.5 land:py-0.5 pl-1.5 text-right tabular-nums">
                {totals[kind][result]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
