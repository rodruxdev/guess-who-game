import type { ComponentProps } from "react";
import { Button } from "./Button";

/** The id of the line of the page that says why nothing can be sent. GameApp has it. */
export const NOTICE_ID = "notice";

type Props = ComponentProps<typeof Button> & { isBlocked: boolean };

/** For everything that needs the server. While it is blocked it does nothing, but it keeps the focus. */
export const SendButton = ({ isBlocked, onClick, "aria-describedby": describedBy, ...props }: Props) => (
  <Button
    {...props}
    aria-disabled={isBlocked || undefined}
    aria-describedby={describedBy ?? (isBlocked ? NOTICE_ID : undefined)}
    onClick={isBlocked ? undefined : onClick}
  />
);
