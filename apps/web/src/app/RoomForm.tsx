import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { RequestFailure } from "../session";
import { isNickname, lastNickname, NICKNAME_LENGTH, rememberNickname } from "./nickname";
import { refusalKey } from "./refusals";
import { type Losing, ReplaceDialog } from "./ReplaceDialog";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";
import { SendButton } from "./ui/SendButton";
import { WritingDialog } from "./WritingDialog";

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
  onSubmit: (nickname: string) => void;
  children: ReactNode;
}

/** The dialog to enter a room, with the nickname. */
export function RoomForm({ entry, title, submit, explained = [], check = () => true, onSubmit, children }: Props) {
  const { losing, waiting, refusal, onAskAgain, onForget, onClose } = entry;
  const { t } = useTranslation();
  const [nickname, setNickname] = useState(lastNickname);
  const [isWrong, setWrong] = useState(false);
  const [open, setOpen] = useState<"writing" | "replace" | null>(null);
  const formId = useId();
  const waitingId = useId();
  const nicknameError = isWrong
    ? t("room.badNickname", { count: NICKNAME_LENGTH })
    : refusal === "offensive_nickname"
      ? t("error.nickname")
      : null;
  const isGeneral = refusal !== null && nicknameError === null && !explained.includes(refusal);
  const error = isGeneral ? refusalKey({ code: refusal }) : null;

  const send = () => {
    rememberNickname(nickname.trim());
    onSubmit(nickname);
  };
  const trySend = (event: FormEvent) => {
    event.preventDefault();
    if (waiting !== null) return;
    if (onAskAgain) return onAskAgain();
    const isRight = isNickname(nickname);
    setWrong(!isRight);
    if (!check() || !isRight) return;
    if (losing) setOpen("replace");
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
        {children}
        <Field
          label={t("room.nickname")}
          error={nicknameError}
          value={nickname}
          maxLength={NICKNAME_LENGTH}
          onChange={(event) => {
            setNickname(event.target.value);
            setWrong(false);
            onForget();
          }}
        />
      </form>
      <Button look="quiet" className="-ml-1 justify-self-start text-left text-[15px]" onClick={() => setOpen("writing")}>
        {t("writing.title")}
      </Button>
      <p role="alert" className="text-error empty:hidden">
        {error && t(error)}
      </p>
      <p id={waitingId} className="text-[15px] text-muted empty:hidden">
        {waiting}
      </p>
      {open === "writing" && <WritingDialog onClose={() => setOpen(null)} />}
      {open === "replace" && losing && (
        <ReplaceDialog
          losing={losing}
          onConfirm={() => {
            setOpen(null);
            send();
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </Dialog>
  );
}
