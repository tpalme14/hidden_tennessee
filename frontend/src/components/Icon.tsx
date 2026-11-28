import type { SVGProps } from "react";

/**
 * Hidden Tennessee interface icons (M07-T03 Increment 1): hand-drawn 24×24
 * line icons in one consistent stroke style, with no icon library. Always
 * decorative — `aria-hidden` and not focusable — because every icon sits
 * beside visible text that carries its meaning.
 */

const PATHS = {
  // Navigation
  discover: (
    <>
      <path d="M3 6.5 8.5 4l7 2.5L21 4v13.5L15.5 20l-7-2.5L3 20z" />
      <path d="M8.5 4v13.5M15.5 6.5V20" />
    </>
  ),
  favorites: (
    <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
  ),
  trips: (
    <>
      <circle cx="6" cy="18" r="2" />
      <path d="M18 8.6c0 2.8-3 5.4-3 5.4s-3-2.6-3-5.4a3 3 0 0 1 6 0z" />
      <circle cx="15" cy="8.5" r="0.9" />
      <path d="M8 18h4.5a2.5 2.5 0 0 0 0-5H11a2.5 2.5 0 0 1 0-5h1" strokeDasharray="1.6 2.2" />
    </>
  ),
  offline: (
    <>
      <path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5" />
      <path d="M4 15.5v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20.5c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6" />
    </>
  ),
  // Actions and states
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5.5 5.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.6v.2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.8 21.2 19.5H2.8z" />
      <path d="M12 10v4.5M12 17.2v.2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  pin: (
    <>
      <path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  book: (
    <>
      <path d="M3.5 5.5c2.8-1.2 5.6-1.2 8.5.5v14c-2.9-1.7-5.7-1.7-8.5-.5z" />
      <path d="M20.5 5.5c-2.8-1.2-5.6-1.2-8.5.5v14c2.9-1.7 5.7-1.7 8.5-.5z" />
    </>
  ),
  arrowLeft: <path d="M19 12H5.5M11 6l-6 6 6 6" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.5H15" />
    </>
  ),
  empty: (
    <>
      <path d="M3 17.5 8.5 9l3.5 5 2.5-3.5 6.5 7" />
      <circle cx="16.5" cy="6.5" r="1.8" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 20,
  ...rest
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "children">) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-icon={name}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
