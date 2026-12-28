/** Original drawings: a tile leaning over the gap it left, and an arrow. */
export function FallingTile({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className} fill="none" stroke="currentColor">
      <path d="M5 27h22" strokeWidth="3" strokeLinecap="round" />
      <rect x="11" y="5" width="12" height="17" rx="2" strokeWidth="2.6" transform="rotate(24 17 14)" />
    </svg>
  );
}

export function ArrowUp({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor">
      <path d="M12 19V5M6 11l6-6 6 6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
