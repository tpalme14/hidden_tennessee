/**
 * A flat, stylised ridge-and-pine silhouette for the page foot (M07-T03),
 * following the approved mockups. Purely decorative and deliberately graphic
 * — not a realistic scene, and not any particular place.
 */
export function RidgeSilhouette() {
  return (
    <svg
      viewBox="0 0 1200 120"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      width="100%"
      height="100%"
    >
      <path
        d="M0 70 C120 40 220 64 320 46 S520 18 640 42 S860 30 980 50 S1130 40 1200 56 V120 H0Z"
        fill="#b8c3a0"
        opacity="0.55"
      />
      <path
        d="M0 88 C140 62 260 84 400 66 S640 48 760 72 S980 58 1080 76 S1170 70 1200 78 V120 H0Z"
        fill="#7f9469"
        opacity="0.6"
      />
      <path
        d="M0 104 C160 88 300 102 460 92 S720 82 880 98 S1100 92 1200 100 V120 H0Z"
        fill="#3e5a44"
        opacity="0.75"
      />
      <g fill="#24503d">
        <path d="M60 120 72 84 84 120zM66 104 72 80 78 104z" />
        <path d="M96 120 104 96 112 120z" />
        <path d="M1100 120 1114 78 1128 120zM1107 100 1114 72 1121 100z" />
        <path d="M1140 120 1150 92 1160 120z" />
        <path d="M1070 120 1078 100 1086 120z" />
      </g>
    </svg>
  );
}
