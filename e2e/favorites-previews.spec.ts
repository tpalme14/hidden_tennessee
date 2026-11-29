import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Page, TestInfo } from "@playwright/test";
import { expectServerView, type FixtureLandmark } from "./helpers/favoritesFixtures";
import { ORIGIN, expect, test } from "./helpers/tripFixtures";

/**
 * M07-T03 Increment 4 — the Favorites map previews (developer decision D3) in
 * a real browser: lazy loading, bounded tile requests, privacy, and
 * accessibility. Real production build and server on `landmarks_test`; the
 * guarded fixtures give five PUBLIC landmarks (the favorites "public" fixture
 * and the four trip-stop fixtures) plus one later made SENSITIVE (redacted)
 * and one retired (unavailable). Favorites are created only through the real
 * API while each landmark is PUBLIC.
 *
 * INTERCEPTED: tile requests are fulfilled locally with a 1×1 PNG and counted
 * (no external requests). Real: IntersectionObserver, Leaflet, layout.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
/** At zoom 12 a 7.5rem-tall preview at most ~22rem wide spans ≤ 3 × 2 tiles of 256 px. */
const MAX_TILES_PER_PREVIEW = 6;
const TILE_PATH = /\/12\/\d+\/\d+\.png$/;

function countTiles(page: Page): string[] {
  const urls: string[] = [];
  void page.route(/tile\.openstreetmap\.org|basemap\.nationalmap\.gov/, (route) => {
    urls.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  return urls;
}

async function save(request: APIRequestContext, landmark: FixtureLandmark) {
  const response = await request.put(`/api/v1/favorites/${landmark.id}`, {
    headers: { Origin: ORIGIN },
  });
  expect(response.status()).toBe(201);
}

async function scan(page: Page, testInfo: TestInfo, state: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  await testInfo.attach(`axe-${state}.json`, {
    contentType: "application/json",
    body: JSON.stringify(
      { violations: results.violations, incomplete: results.incomplete },
      null,
      2,
    ),
  });
  console.log(
    `[axe] ${state}: ${JSON.stringify({
      violations: results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.length,
      })),
      incomplete: results.incomplete.map((i) => ({ id: i.id, nodes: i.nodes.length })),
    })}`,
  );
  expect(
    results.violations.map((v) => `${v.id} (${v.impact})`),
    `axe in ${state}`,
  ).toEqual([]);
}

const previews = (page: Page) => page.getByTestId("favorite-map-preview");

test("previews load lazily with bounded tiles, never for redacted or unavailable entries, and stay inert", async ({
  page,
  trips,
}, testInfo) => {
  test.setTimeout(120_000);
  const tiles = countTiles(page);
  await trips.signUpAndIn(page.request);
  // Saved oldest-first, so the list (newest first) is: retired, hidden, stops 4…1, public.
  await save(page.request, trips.public);
  for (const stop of trips.stops) await save(page.request, stop);
  await save(page.request, trips.hidden);
  await save(page.request, trips.retired);
  await trips.makeHiddenSensitive();
  await trips.retire();
  await expectServerView(page.request, trips.hidden, "minimal");
  await expectServerView(page.request, trips.retired, "not_found");

  // A short viewport: only the first cards are near the screen.
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/favorites");
  await expect(previews(page)).toHaveCount(7);
  const states = async () => previews(page).evaluateAll((els) => els.map((e) => e.dataset.state));

  // The redacted (2nd) and unavailable (1st) entries are fallbacks with no map, ever.
  await expect
    .poll(states)
    .toEqual([
      "fallback",
      "fallback",
      expect.stringMatching(/map|fallback/),
      expect.stringMatching(/map|fallback/),
      expect.stringMatching(/map|fallback/),
      expect.stringMatching(/map|fallback/),
      expect.stringMatching(/map|fallback/),
    ]);
  // Lazy: the last card (far below the fold) has not mounted a map or fetched a tile.
  expect((await states()).at(-1)).toBe("fallback");
  const mapsBefore = (await states()).filter((s) => s === "map").length;
  expect(mapsBefore).toBeGreaterThan(0);
  expect(mapsBefore).toBeLessThan(5);
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  expect(tiles.length).toBeLessThanOrEqual(mapsBefore * MAX_TILES_PER_PREVIEW);

  // Scrolling through the list mounts each remaining preview as it nears the
  // screen (one skipped past without nearing it would stay unmounted) — still
  // within the per-preview bound.
  for (const preview of await previews(page).all()) {
    await preview.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
  }
  await expect.poll(async () => (await states()).filter((s) => s === "map").length).toBe(5);
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  expect(tiles.length).toBeLessThanOrEqual(5 * MAX_TILES_PER_PREVIEW);
  expect(await states()).toEqual(["fallback", "fallback", "map", "map", "map", "map", "map"]);
  // Every tile is a fixed-zoom tile request carrying nothing but its coordinates.
  for (const url of tiles) {
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(TILE_PATH);
    expect(parsed.search).toBe("");
  }

  // Privacy: no coordinates as text, and the fallbacks carry no map at all.
  await expect(page.locator("main")).not.toContainText(/160\.\d|latitude|longitude/i);
  for (const index of [0, 1]) {
    await expect(previews(page).nth(index).locator(".leaflet-container")).toHaveCount(0);
  }

  // Accessibility: previews are hidden from assistive technology and contain
  // nothing focusable; keyboard focus moves from Remove to Remove, never into a map.
  for (const preview of await previews(page).all()) {
    await expect(preview).toHaveAttribute("aria-hidden", "true");
    await expect(preview.locator("a, button, input, [tabindex]")).toHaveCount(0);
  }
  await page
    .getByRole("button", { name: /^Remove/ })
    .first()
    .focus();
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    const insidePreview = await page.evaluate(
      () => document.activeElement?.closest("[data-testid='favorite-map-preview']") !== null,
    );
    expect(insidePreview).toBe(false);
  }
  await expect(page.getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  await scan(page, testInfo, "favorites-previews-375");
  await page.setViewportSize({ width: 1280, height: 860 });
  await scan(page, testInfo, "favorites-previews-1280");
});
