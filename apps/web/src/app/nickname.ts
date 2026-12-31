import { type Nickname, NICKNAMES } from "@whox-that/core/shared";

const NICKNAME_KEY = "whox-that.nickname";

/** Null if it isn't one of the list. */
export const nicknameIn = (text: string | null): Nickname | null => NICKNAMES.find((code) => code === text) ?? null;

export function lastNickname(): Nickname | null {
  try {
    return nicknameIn(localStorage.getItem(NICKNAME_KEY));
  } catch {
    return null;
  }
}

export function rememberNickname(nickname: Nickname | null): void {
  try {
    if (nickname === null) localStorage.removeItem(NICKNAME_KEY);
    else localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    // Storage can be blocked. The person chooses it again.
  }
}
