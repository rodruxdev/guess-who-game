import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

/** What time it is in the server, whatever the clock of the computer says. */
export const ServerNow = createContext<() => number | null>(() => null);

/**
 * The whole seconds until a moment of the server, and 0 after it. Null without a moment. It only draws again the
 * component that uses it, so use it in a small one, and never where a screen reader would read each second.
 */
export function useSecondsLeft(until: number | null): number | null {
  const serverNow = useContext(ServerNow);
  const msLeft = useCallback(() => {
    const now = serverNow();
    return until === null || now === null ? null : until - now;
  }, [until, serverNow]);
  const subscribe = useCallback(
    (listener: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wait = () => {
        const left = msLeft();
        if (left === null) return;
        // When the second changes. It goes on after the end, because the next message can move the clock a little.
        timer = setTimeout(
          () => {
            listener();
            wait();
          },
          left > 0 ? left % 1_000 || 1_000 : 1_000,
        );
      };
      wait();
      return () => clearTimeout(timer);
    },
    [msLeft],
  );
  return useSyncExternalStore(subscribe, () => {
    const left = msLeft();
    return left === null ? null : Math.max(0, Math.ceil(left / 1_000));
  });
}

/** Such as "1:05". */
export const clockText = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
