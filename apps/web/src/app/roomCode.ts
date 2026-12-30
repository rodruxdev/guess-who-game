import { useEffect, useRef } from "react";
import { roomCodeSchema } from "@whox-that/core/protocol";

const PARAMETER = "room";

/** Whether a room could have it, also with small letters. */
export const isRoomCode = (typed: string): boolean => roomCodeSchema.safeParse(typed).success;

/** What goes after # never reaches a server. */
export const linkTo = (code: string): string =>
  `${location.origin}${location.pathname}${location.search}#${PARAMETER}=${code}`;

/** The code of a link, only once: a reload doesn't ask again. */
function takeCode(): string | null {
  const code = new URLSearchParams(location.hash.slice(1)).get(PARAMETER);
  if (code !== null) history.replaceState(history.state, "", `${location.pathname}${location.search}`);
  return code;
}

/** Tells the code of a link to a room, also when it is opened in a tab where the game is already open. */
export function useRoomLink(onCode: (code: string) => void): void {
  const tell = useRef(onCode);
  useEffect(() => {
    tell.current = onCode;
  });
  useEffect(() => {
    const read = () => {
      const code = takeCode();
      if (code !== null) tell.current(code);
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
}
