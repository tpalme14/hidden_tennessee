export interface CategoryStyle {
  color: string;
  label: string;
}

/**
 * Category colours (M07-T03: the Modern Expedition earth palette, identical
 * to the `--ht-cat-*` tokens; each carries a white glyph at ≥ 3:1, checked in
 * tokens.contrast.test.ts). Colour is a secondary cue only: every marker also
 * carries its category's distinct glyph (shape), and the category name is
 * always shown as text in the popup and the accessible name (spec
 * LANDMARK_DISCOVERY_SPEC.md §4.2: "color and marker shape alone must not
 * communicate category"). Slugs/labels match the approved M01-T05 mapping.
 */
const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  arch: { color: "#a24f22", label: "Natural Arch" },
  bald: { color: "#5f6f2f", label: "Mountain Bald" },
  falls: { color: "#2a6f76", label: "Waterfall" },
  lake: { color: "#2b5f8e", label: "Lake" },
  other: { color: "#7b6219", label: "Other Natural Feature" },
  peak: { color: "#3a6044", label: "Mountain Peak" },
  rock: { color: "#6a5a4b", label: "Rock Formation" },
  sink: { color: "#74466f", label: "Sinkhole" },
};

const FALLBACK_STYLE: CategoryStyle = { color: "#374151", label: "Landmark" };

export function categoryColor(slug: string): string {
  return (CATEGORY_STYLES[slug] ?? FALLBACK_STYLE).color;
}

export function categoryLabel(slug: string): string {
  return (CATEGORY_STYLES[slug] ?? FALLBACK_STYLE).label;
}
