import { useTranslation } from "react-i18next";
import { ELEMENT_COLORS } from "../../scene/palette";
import { ELEMENT_KINDS, SYMBOL_PATHS } from "../../scene/symbols";

/** Four of the game's tiles fall and rise until the board can be seen. Without motion they stand. */
export function BoardLoading() {
  const { t } = useTranslation();
  return (
    <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-3 p-4 text-ink">
      <div className="flex gap-2 border-b-4 border-ink px-3 perspective-[340px]">
        {ELEMENT_KINDS.map((kind, index) => (
          <svg
            key={kind}
            viewBox="0 0 100 128"
            aria-hidden="true"
            style={{ animationDelay: `${index * 160}ms` }}
            className="w-11 origin-bottom animate-tile small:w-8"
          >
            <rect x="4" y="4" width="92" height="124" rx="9" fill={ELEMENT_COLORS[kind].surface} stroke="currentColor" strokeWidth="7" />
            <path d={SYMBOL_PATHS[kind]} transform="translate(20 34) scale(.6)" fill="var(--color-parchment)" fillRule="evenodd" />
          </svg>
        ))}
      </div>
      <p className="text-center">{t("board.loading")}</p>
    </div>
  );
}
