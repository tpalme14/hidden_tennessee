import { CATEGORY_GLYPHS, glyphFor } from "./categoryGlyphs";
import styles from "./CategoryIcon.module.css";

/**
 * Category glyphs on coloured tiles (M07-T03), for result rows, profiles,
 * favorites, and libraries. Decorative: the category NAME is always shown as
 * text beside it (Specification 2 §4.2 — colour and shape alone never
 * communicate category). White glyphs on each tile meet 3:1
 * (tokens.contrast.test.ts). Unknown slugs fall back to the "other" glyph.
 */

export const CATEGORY_SLUGS = Object.keys(CATEGORY_GLYPHS);

export function CategoryIcon({
  category,
  size = "md",
}: {
  category: string;
  size?: "sm" | "md" | "lg";
}) {
  const slug = category in CATEGORY_GLYPHS ? category : "other";
  return (
    <span className={`${styles.tile} ${styles[size]}`} data-category={slug} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {glyphFor(slug).map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}
