/**
 * The Hidden Tennessee emblem (M07-T03 Increment 1): a compass rose framing
 * mountain peaks with a winding burnt-orange river. Decorative wherever it is
 * used — the wordmark beside it carries the name. The same artwork is the
 * standalone `public/icons/icon.svg`, from which the PWA icons are rendered.
 */
export function BrandEmblem({ size = 56 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-testid="brand-emblem"
    >
      {/* Compass points: north in burnt orange, the others parchment. */}
      <path d="M32 1.5 35.2 12h-6.4z" fill="#f3b36b" />
      <path d="M32 62.5 28.8 52h6.4z" fill="#f7efdf" />
      <path d="M1.5 32 12 28.8v6.4z" fill="#f7efdf" />
      <path d="M62.5 32 52 35.2v-6.4z" fill="#f7efdf" />
      <path
        d="M12.5 12.5 18 21l-3 3zM51.5 12.5 43 18l3 3zM12.5 51.5 21 46l-3-3zM51.5 51.5 46 43l-3 3z"
        fill="#c9a874"
      />
      {/* Ring. */}
      <circle cx="32" cy="32" r="20.5" fill="#1b3a2d" stroke="#f7efdf" strokeWidth="2.4" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="#c9a874" strokeWidth="0.9" />
      {/* Mountains. */}
      <path d="m15.5 40.5 9-14 5 7 4.5-6.5 9.5 13.5z" fill="#f7efdf" />
      <path d="m24.5 26.5 2.8 4.3-1.7-.9-1.9 1.6-1.6-1z" fill="#1b3a2d" opacity="0.35" />
      <path d="m34 27 3.6 5.1-2-.8-1.6 1.5-1.4-1.2z" fill="#1b3a2d" opacity="0.35" />
      <path d="m15.5 40.5 9-14 5 7" fill="none" stroke="#1b3a2d" strokeWidth="1.2" />
      {/* River. */}
      <path
        d="M22 47.5c4-1.2 9.5-1 10.5-3.2s-4.2-2.4-3.4-4.6c.6-1.6 4-1.9 6.4-2.4"
        fill="none"
        stroke="#e2863b"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
