import { useState } from "react";
import type { SessionSnapshot } from "../session";
import { type SignInReturn, useSignInReturn, whyNotSignedIn } from "./signInReturn";

/** What has just happened with the account. The home screen says it once. */
export type AccountNews = "signedIn" | "signedOut" | "deleted";

/** Which dialog of the account is open, and what the home screen says about it. */
export function useAccount({ place, me }: Pick<SessionSnapshot, "place" | "me">) {
  const [open, setOpen] = useState<"signIn" | "account" | null>(null);
  const [back, setBack] = useState<SignInReturn | null>(null);
  const [left, setLeft] = useState<Exclude<AccountNews, "signedIn"> | null>(null);
  useSignInReturn(setBack);
  // It is old in the next visit to the home screen.
  if (place !== null && (back ?? left) !== null) {
    setBack(null);
    setLeft(null);
  }

  // Null while nobody knows it. Then the person is shown neither as a guest nor with an account.
  const who = me?.ok ? me.value : null;
  const isAccount = who?.type === "account";
  const canSignIn = who?.type === "guest" && who.signIn.length > 0;
  // With an account, they have only opened the same link twice.
  const whyNot = canSignIn && back?.error != null ? whyNotSignedIn(back.error) : null;
  const signedIn = isAccount && back ? "signedIn" : null;

  return {
    isAccount,
    canSignIn,
    whyNot,
    news: left ?? signedIn,
    dialog: canSignIn && (open === "signIn" || whyNot) ? "signIn" : isAccount && open === "account" ? "account" : null,
    open: setOpen,
    close: () => {
      setOpen(null);
      setBack(null);
    },
    /** The session has already gone home. */
    end: (how: Exclude<AccountNews, "signedIn">) => {
      setOpen(null);
      setBack(null);
      setLeft(how);
    },
  } as const;
}
