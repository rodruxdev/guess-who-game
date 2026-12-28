import { SYMBOL_PATHS, type ElementKind } from "./symbols";

export function ElementSymbol({ kind }: { kind: ElementKind }) {
  return (
    <svg className="gw-symbol" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path d={SYMBOL_PATHS[kind]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
