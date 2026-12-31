import type { TFunction } from "i18next";
import { createContext, useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { type Language, type Nickname, nicknameText } from "@whox-that/core/shared";

/** The one of the screens. Each person reads everything in theirs. */
export const useLanguage = () => useTranslation().i18n.language as Language;

/** How a person of a room is called. */
export const nameText = (t: TFunction, language: Language, nickname: Nickname | null): string =>
  nickname === null ? t("guest") : nicknameText(nickname, language);

/** The name of the friend, in a game with one. */
export const FriendName = createContext<string | null>(null);

/**
 * For every text about the rival. In a game with a friend it takes the version of the text that ends in `_friend`,
 * if there is one, with their name as `friend`.
 */
export function useGameTexts(): TFunction {
  const { t } = useTranslation();
  const friend = useContext(FriendName);
  return useMemo(() => {
    if (friend === null) return t;
    const plain = t as (key: string, options: object) => string;
    const withFriend = (key: string, options?: object) => plain(key, { context: "friend", friend, ...options });
    return withFriend as unknown as TFunction;
  }, [t, friend]);
}
