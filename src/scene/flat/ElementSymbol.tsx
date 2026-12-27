import { SYMBOL_URLS } from "../symbols/symbolFiles";
import { SYMBOL_PATHS, type ElementKind } from "../symbols/symbols";

export function ElementSymbol({ kind }: { kind: ElementKind }) {
  const url = SYMBOL_URLS[kind];
  if (url) {
    const mask = `url("${url}") center / contain no-repeat`;
    return <span className="gw-symbol" style={{ mask, background: "currentColor" }} aria-hidden="true" />;
  }
  return (
    <svg className="gw-symbol" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path d={SYMBOL_PATHS[kind]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
