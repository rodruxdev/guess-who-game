import { nicknameSchema } from "@whox-that/core/protocol";

/** The same as the one of `nicknameSchema`. */
export const NICKNAME_LENGTH = 20;
const NICKNAME_KEY = "whox-that.nickname";

export const isNickname = (typed: string): boolean => nicknameSchema.safeParse(typed).success;

export function lastNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function rememberNickname(nickname: string): void {
  try {
    if (nickname === "") localStorage.removeItem(NICKNAME_KEY);
    else localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    // Storage can be blocked. The person writes it again.
  }
}
