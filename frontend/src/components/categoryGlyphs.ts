/**
 * The eight category glyphs as fixed path data (M07-T03), shared by the React
 * category tiles (`CategoryIcon`) and the map markers' static icon HTML.
 * 24×24 viewBox, stroked, round caps. Constants only — never landmark data.
 */
export const CATEGORY_GLYPHS: Readonly<Record<string, readonly string[]>> = {
  falls: [
    "M7 4v11M11 4v13M15 4v11",
    "M4 18.5c1.3 0 1.3 1 2.7 1s1.3-1 2.6-1 1.3 1 2.7 1 1.3-1 2.6-1 1.3 1 2.7 1 1.3-1 2.7-1",
    "M4 4h16",
  ],
  arch: ["M3.5 20V12a8.5 8.5 0 0 1 17 0v8", "M7.5 20v-7a4.5 4.5 0 0 1 9 0v7", "M2.5 20h19"],
  lake: [
    "M3 9c1.5 0 1.5-1.2 3-1.2S7.5 9 9 9s1.5-1.2 3-1.2S13.5 9 15 9s1.5-1.2 3-1.2S19.5 9 21 9",
    "M3 13.5c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2",
    "M3 18c1.5 0 1.5-1.2 3-1.2S7.5 18 9 18s1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2",
  ],
  peak: ["m2.5 19.5 7-12 3.5 6 2.5-3.5 6 9.5z", "m7.6 10.8 1.9 1.6 1.5-1.8"],
  bald: [
    "M2.5 18.5c3-6.5 6-9 9.5-9s6.5 2.5 9.5 9",
    "M2.5 18.5h19",
    "M8 13.2v-1.4M11 11.6v-1.4M14 11.8v-1.4M17 13.4V12",
  ],
  rock: ["m4 19.5 2.5-7 3-3 2.5 2 3-4.5 3.5 4 1.5 8.5z", "m9.5 9.5 1 4.5 3-2.5M15 7l.5 5"],
  sink: [
    "M2.5 8.5h19",
    "M4.5 8.5c1 4.5 3.8 8 7.5 8s6.5-3.5 7.5-8",
    "M8.5 11.5c.8 1.6 2 2.4 3.5 2.4s2.7-.8 3.5-2.4",
  ],
  other: [
    "M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5zM18.5 15.5c.3 1.9.9 2.6 2.8 2.8-1.9.3-2.5.9-2.8 2.8-.3-1.9-.9-2.5-2.8-2.8 1.9-.2 2.5-.9 2.8-2.8z",
  ],
};

export function glyphFor(category: string): readonly string[] {
  return CATEGORY_GLYPHS[category] ?? CATEGORY_GLYPHS.other!;
}

/** Static SVG markup for a glyph (fixed constants only; safe for Leaflet DivIcon HTML). */
export function glyphSvgMarkup(category: string, strokeWidth = 2): string {
  const paths = glyphFor(category)
    .map((d) => `<path d="${d}"/>`)
    .join("");
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}
