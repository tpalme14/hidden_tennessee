/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

/**
 * M07-T03 Increment 4 — list semantics guard. Safari/VoiceOver drops the list
 * role from lists styled `list-style: none`, so every list the application
 * styles that way must carry an explicit `role="list"` in its markup. This
 * checks the source: each CSS Module class with `list-style: none` is used
 * only on `<ul>`/`<ol>` elements that also declare `role="list"`.
 *
 * CSS imports are blanked in unit tests, so vitest.config.ts injects the CSS
 * Module sources (as for tokens.contrast.test.ts); TSX is read with Vite's
 * `?raw` glob (no Node APIs in `src/`).
 */

declare const __MODULE_CSS_SOURCES__: Record<string, string>;
const css = __MODULE_CSS_SOURCES__;
const tsx = import.meta.glob("../**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** `[cssFile, className]` for every rule that sets `list-style: none` on a single class. */
function unstyledListClasses(): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  for (const [file, text] of Object.entries(css)) {
    for (const match of text.matchAll(/\.([A-Za-z][\w-]*)\s*\{[^}]*list-style:\s*none/g)) {
      found.push([file, match[1]!]);
    }
  }
  return found;
}

describe("unstyled lists keep list semantics", () => {
  it("the CSS sources are readable", () => {
    // Without real source text, the guard below would pass vacuously.
    expect(Object.keys(css).length).toBeGreaterThan(10);
    expect(Object.values(css).some((t) => t.includes("list-style"))).toBe(true);
    expect(Object.keys(tsx).length).toBeGreaterThan(20);
    expect(Object.values(tsx).some((t) => t.includes("className={styles."))).toBe(true);
  });

  it('every list element using a `list-style: none` class has role="list"', () => {
    const classes = unstyledListClasses();
    expect(classes.length).toBeGreaterThan(5);
    const problems: string[] = [];
    for (const [cssFile, className] of classes) {
      const base = cssFile.split("/").pop()!;
      for (const [file, source] of Object.entries(tsx)) {
        if (file.endsWith(".test.tsx") || !source.includes(base)) continue;
        const pattern = new RegExp(
          `<(ul|ol)\\b([^>]*?)className=\\{styles\\.${className}\\}([^>]*?)>`,
          "gs",
        );
        for (const m of source.matchAll(pattern)) {
          if (!/role="list"/.test(`${m[2]}${m[3]}`))
            problems.push(`${file}: <${m[1]} .${className}>`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
