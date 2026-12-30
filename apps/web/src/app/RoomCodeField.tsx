import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ROOM_CODE_LENGTH } from "@whox-that/core/protocol";
import { Field } from "./ui/Field";

interface Props {
  code: string;
  error: string | null;
  onCode: (code: string) => void;
  children?: ReactNode;
}

/** On the home screen and in the form to join. A code that was copied can come with spaces. */
export function RoomCodeField({ code, error, onCode, children }: Props) {
  const { t } = useTranslation();
  return (
    <Field
      label={t("home.codeLabel")}
      error={error}
      value={code}
      placeholder={t("home.codePlaceholder")}
      autoCapitalize="characters"
      onChange={(event) => onCode(event.target.value.replace(/\s/g, "").slice(0, ROOM_CODE_LENGTH))}
    >
      {children}
    </Field>
  );
}
