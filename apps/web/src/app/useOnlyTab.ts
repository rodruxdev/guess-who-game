import { useEffect, useState } from "react";
import { isBackFromSignIn } from "./signInReturn";

const LOCK = "whox-that.playing-tab";
/** A page that is being reloaded needs a moment to let go. Until then, nothing is shown. */
const LETTING_GO_MS = 500;

/**
 * Whether this tab is the one that plays. The browser gives its lock to one tab at a time and
 * takes it back when the tab closes, so the tabs don't need to talk to each other.
 */
export function useOnlyTab() {
  const [place, setPlace] = useState<"unknown" | "here" | "elsewhere">("unknown");
  /**
   * A new object asks again: waiting for a turn, or taking it from the other tab. The link of an email opens a new
   * tab, and the person wants to go on there. The other one would still have the connection of who they were before.
   */
  const [request, setRequest] = useState(() => ({ steal: isBackFromSignIn() }));

  useEffect(() => {
    let isOver = false;
    let letGo = () => {};
    const untilLetGo = new Promise<void>((resolve) => (letGo = resolve));
    const waiting = new AbortController();
    const timer = setTimeout(() => setPlace("elsewhere"), LETTING_GO_MS);

    let hadTurn = false;
    const play = () => {
      clearTimeout(timer);
      hadTurn = true;
      if (!isOver) setPlace("here");
      return untilLetGo;
    };
    const lose = () => {
      clearTimeout(timer);
      if (isOver) return;
      // The browser refuses to give locks, so there is no way to know about other tabs.
      if (!hadTurn) return setPlace("here");
      setPlace("elsewhere");
      setRequest({ steal: false });
    };
    // Only on https and localhost. Without it, every tab can play.
    const locks = navigator.locks as LockManager | undefined;
    const options = request.steal ? { steal: true } : { signal: waiting.signal };
    if (locks) locks.request(LOCK, options, play).catch(lose);
    else void Promise.resolve().then(play);

    return () => {
      isOver = true;
      clearTimeout(timer);
      waiting.abort();
      letGo();
    };
  }, [request]);

  return { place, playHere: () => setRequest({ steal: true }) };
}
