import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Nickname, NICKNAMES, nicknameText } from "@whox-that/core/shared";
import type { RequestFailure } from "../session";
import { useLanguage } from "./friend";
import { lastNickname, nicknameIn, rememberNickname } from "./nickname";
import { refusalKey } from "./refusals";
import { type Losing, ReplaceDialog } from "./ReplaceDialog";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { SendButton } from "./ui/SendButton";

/** What creating a room and joining one need from the page. */
export interface RoomEntry {
  /** What the person would lose. Null if nothing, or if nobody knows yet. */
  readonly losing: Losing | null;
  /** The code of the room where they already are. */
  readonly ownRoom: string | null;
  /** Why it can't be sent yet. */
  readonly waiting: string | null;
  /** Why the last try was refused. */
  readonly refusal: RequestFailure | null;
  /** Instead of sending: nobody could say what the person would lose, so this asks again. */
  readonly onAskAgain: (() => void) | null;
  /** The person has changed something after a refusal. */
  readonly onForget: () => void;
  readonly onClose: () => void;
}

interface Props {
  entry: RoomEntry;
  title: string;
  submit: string;
  /** The refusals that `children` explain. */
  explained?: readonly RequestFailure[];
  /** Whether what `children` have is right. */
  check?: () => boolean;
  onSubmit: (nickname: Nickname | null) => void;
  children: ReactNode;
}

/** The dialog to enter a room, with the nickname. */
export function RoomForm({ entry, title, submit, explained = [], check = () => true, onSubmit, children }: Props) {
  const { losing, waiting, refusal, onAskAgain, onForget, onClose } = entry;
  const { t } = useTranslation();
  const language = useLanguage();
  const [nickname, setNickname] = useState(lastNickname);
  const [isReplacing, setReplacing] = useState(false);
  const formId = useId();
  const waitingId = useId();
  const nicknameId = useId();
  const names = NICKNAMES.map((code) => ({ code, name: nicknameText(code, language) }));
  names.sort((one, other) => one.name.localeCompare(other.name, language));
  const error = refusal !== null && !explained.includes(refusal) ? refusalKey({ code: refusal }) : null;

  const send = () => {
    rememberNickname(nickname);
    onSubmit(nickname);
  };
  const trySend = (event: FormEvent) => {
    event.preventDefault();
    if (waiting !== null) return;
    if (onAskAgain) return onAskAgain();
    if (!check()) return;
    if (losing) setReplacing(true);
    else send();
  };

  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button look="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <SendButton
            look="primary"
            type="submit"
            form={formId}
            isBlocked={waiting !== null}
            aria-describedby={waiting === null ? undefined : waitingId}
          >
            {onAskAgain ? t("action.retry") : submit}
          </SendButton>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={trySend} className="grid gap-4">
        <p className="font-semibold">{t("room.onlyKnown")}</p>
        {children}
        <div>
          <label htmlFor={nicknameId} className="mb-1.5 block text-[15px] text-muted">
            {t("room.nickname")}
          </label>
          <select
            id={nicknameId}
            value={nickname ?? ""}
            className="min-h-12 w-full rounded-md border-2 border-edge bg-white px-3"
            onChange={(event) => {
              setNickname(nicknameIn(event.target.value));
              onForget();
            }}
          >
            <option value="">{t("guest")}</option>
            {names.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </form>
      <p className="text-[15px] text-muted">{t("writing.friend")}</p>
      <p role="alert" className="text-error empty:hidden">
        {error && t(error)}
      </p>
      <p id={waitingId} className="text-[15px] text-muted empty:hidden">
        {waiting}
      </p>
      {isReplacing && losing && (
        <ReplaceDialog
          losing={losing}
          onConfirm={() => {
            setReplacing(false);
            send();
          }}
          onClose={() => setReplacing(false)}
        />
      )}
    </Dialog>
  );
}
