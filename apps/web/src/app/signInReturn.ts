import { useEffect, useRef } from "react";

/** The page of the game, with a mark. After signing in, the browser comes back to it. */
export const COME_BACK_TO = `${import.meta.env.BASE_URL}?from=sign-in`;

/** Anybody can write such an address, so it doesn't mean that the person is signed in. `me` says that. */
export interface SignInReturn {
  /** The code of why they couldn't. Null if they could. */
  readonly error: string | null;
}

function readAddress(): SignInReturn | null {
  const sent = new URLSearchParams(location.search);
  const error = sent.get("error");
  return error !== null || sent.get("from") === "sign-in" ? { error } : null;
}

/** Whether this page has just been opened by a link of an email, or by Google or GitHub. */
export const isBackFromSignIn = (): boolean => readAddress() !== null;

/** Tells it only once: the address is clean at once, so a reload says nothing. */
export function useSignInReturn(onReturn: (back: SignInReturn) => void): void {
  const tell = useRef(onReturn);
  useEffect(() => {
    tell.current = onReturn;
  });
  useEffect(() => {
    const back = readAddress();
    if (back === null) return;
    history.replaceState(history.state, "", `${location.pathname}${location.hash}`);
    tell.current(back);
  }, []);
}

/** Which text explains the error. The code itself is never shown. */
export function whyNotSignedIn(error: string): `signIn.failed.${"link" | "email" | "other"}` {
  if (error === "INVALID_TOKEN") return "signIn.failed.link";
  // From Google or GitHub.
  if (error === "email_not_verified" || error === "email_not_found") return "signIn.failed.email";
  return "signIn.failed.other";
}
