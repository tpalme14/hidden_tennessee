import { describe, expect, it } from "vitest";

// tokens.css's source text, injected by vitest.config.ts (CSS imports are
// blanked in unit tests).
declare const __DESIGN_TOKENS_CSS__: string;
const css = __DESIGN_TOKENS_CSS__;

/**
 * M07-T03 — every colour pair the design system uses meets WCAG 2.2 AA:
 * 4.5:1 for normal text (1.4.3), 3:1 for focus indicators, control boundaries,
 * and meaningful graphics (1.4.11). Reads the real tokens.css, so a colour
 * change that breaks contrast fails here.
 */

const raw = new Map(
  [...css.matchAll(/(--ht-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
);

function token(name: string, seen = new Set<string>()): string {
  const value = raw.get(name);
  if (value === undefined) throw new Error(`unknown token ${name}`);
  const reference = /^var\((--ht-[a-z0-9-]+)\)$/.exec(value);
  if (reference) {
    if (seen.has(name)) throw new Error(`cycle at ${name}`);
    return token(reference[1]!, new Set(seen).add(name));
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${name} is not a #rrggbb colour: ${value}`);
  return value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT = 4.5;
const NON_TEXT = 3;

// [foreground, background, minimum, purpose]
const PAIRS: [string, string, number, string][] = [
  ["--ht-color-text", "--ht-color-page", TEXT, "body text on the page"],
  ["--ht-color-text", "--ht-color-surface", TEXT, "body text on cards"],
  ["--ht-color-text", "--ht-color-surface-sunken", TEXT, "body text on sunken panels"],
  ["--ht-color-text", "--ht-moss-100", TEXT, "text in guidance notices"],
  ["--ht-color-text", "--ht-orange-100", TEXT, "text in caution notices"],
  ["--ht-color-text-muted", "--ht-color-page", TEXT, "muted text on the page"],
  ["--ht-color-text-muted", "--ht-color-surface", TEXT, "muted text on cards"],
  ["--ht-color-heading", "--ht-color-page", TEXT, "headings on the page"],
  ["--ht-color-link", "--ht-color-page", TEXT, "links on the page"],
  ["--ht-color-link", "--ht-color-surface", TEXT, "links on cards"],
  ["--ht-moss-600", "--ht-color-surface", TEXT, "moss labels on cards"],
  ["--ht-orange-700", "--ht-color-surface", TEXT, "accent text on cards"],
  ["--ht-white", "--ht-orange-600", TEXT, "primary button"],
  ["--ht-white", "--ht-orange-700", TEXT, "primary button hover"],
  ["--ht-white", "--ht-forest-700", TEXT, "solid forest button"],
  ["--ht-color-header-text", "--ht-color-header", TEXT, "header text"],
  ["--ht-color-header-active", "--ht-color-header", TEXT, "active navigation"],
  ["--ht-forest-800", "--ht-parchment-100", TEXT, "header light button"],
  ["--ht-danger-700", "--ht-color-surface", TEXT, "danger text on cards"],
  ["--ht-danger-700", "--ht-danger-100", TEXT, "error panel text"],
  ["--ht-color-focus", "--ht-color-page", NON_TEXT, "focus ring on the page"],
  ["--ht-color-focus", "--ht-color-surface", NON_TEXT, "focus ring on cards"],
  ["--ht-color-focus-on-dark", "--ht-color-header", NON_TEXT, "focus ring in the header"],
  ["--ht-color-control-border", "--ht-color-surface", NON_TEXT, "input and button borders"],
  [
    "--ht-color-control-border",
    "--ht-color-page",
    NON_TEXT,
    "input and button borders on the page",
  ],
  ["--ht-white", "--ht-cat-falls", NON_TEXT, "waterfall glyph"],
  ["--ht-white", "--ht-cat-arch", NON_TEXT, "arch glyph"],
  ["--ht-white", "--ht-cat-lake", NON_TEXT, "lake glyph"],
  ["--ht-white", "--ht-cat-peak", NON_TEXT, "peak glyph"],
  ["--ht-white", "--ht-cat-bald", NON_TEXT, "bald glyph"],
  ["--ht-white", "--ht-cat-rock", NON_TEXT, "rock glyph"],
  ["--ht-white", "--ht-cat-sink", NON_TEXT, "sinkhole glyph"],
  ["--ht-white", "--ht-cat-other", NON_TEXT, "other-feature glyph"],
];

describe("design token contrast (WCAG 2.2 AA)", () => {
  it.each(PAIRS)("%s on %s ≥ %s:1 — %s", (fg, bg, minimum) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(minimum);
  });

  it("the contrast function matches known WCAG values", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});
