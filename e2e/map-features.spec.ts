import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Page } from "@playwright/test";
import { readOfflineState } from "./helpers/offlineState";
import { ORIGIN, expect, test } from "./helpers/tripFixtures";

/**
 * M07-MAP — mouse-wheel zoom, selectable basemaps, and static offline
 * topographic overview images (Specification 2 §3.2 clarification;
 * Specification 6 §7.5, AC-42 to AC-45; ADR-004 amendment 2026-11-29).
 *
 * REAL Chromium and canvas, the production build and server on `landmarks_test`
 * (the overview-image journeys use the guarded trip fixtures). INTERCEPTED:
 * every tile request (OpenStreetMap and USGS) is answered locally with a
 * solid-colour PNG carrying `Access-Control-Allow-Origin: *`, so no external
 * tile server is contacted. These tests therefore do NOT prove the live USGS
 * service's availability or CORS headers (observed separately with curl).
 * The discovery journeys intercept the discovery API with synthetic fixtures.
 */

const TILE_RGB: [number, number, number] = [51, 102, 204]; // #3366cc
const MARKER_RGB: [number, number, number] = [176, 74, 18]; // --ht-orange-600, landmark marker
const BADGE_RGB: [number, number, number] = [27, 58, 45]; // --ht-forest-800, trip badges

const CATEGORIES = [
  { slug: "arch", label: "Natural Arch" },
  { slug: "falls", label: "Waterfall" },
  { slug: "peak", label: "Mountain Peak" },
];
const ITEMS = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    display_name: "Alpha Falls",
    category: "falls",
    latitude: 35.6,
    longitude: -85.6,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    display_name: "Bravo Peak",
    category: "peak",
    latitude: 35.9,
    longitude: -84.9,
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    display_name: "Charlie Arch",
    category: "arch",
    latitude: 36.2,
    longitude: -86.3,
  },
];

/** A 1×1 PNG of TILE_RGB, made by the browser itself (drawn scaled, it fills a tile). */
async function solidTilePng(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(([r, g, b]) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, 1, 1);
    return canvas.toDataURL("image/png");
  }, TILE_RGB);
  return Buffer.from(dataUrl.split(",")[1]!, "base64");
}

interface TileLog {
  osm: string[];
  /** Every USGSTopo request (interactive map tiles and overview-image fetches). */
  topo: string[];
  imagery: string[];
  /** USGSTopo requests made by `fetch()` — the overview-image generator only (map tiles are `<img>`). */
  snapshot: string[];
}

/** Answers every tile request locally; `usgsStatus` lets a test fail the USGS service. */
async function interceptTiles(page: Page, options: { usgsStatus?: number } = {}): Promise<TileLog> {
  await page.goto("about:blank");
  const png = await solidTilePng(page);
  const log: TileLog = { osm: [], topo: [], imagery: [], snapshot: [] };
  await page.route(/tile\.openstreetmap\.org/, (route) => {
    log.osm.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: png });
  });
  await page.route(/basemap\.nationalmap\.gov/, (route) => {
    const url = route.request().url();
    if (url.includes("/USGSTopo/")) log.topo.push(url);
    else log.imagery.push(url);
    if (url.includes("/USGSTopo/") && route.request().resourceType() === "fetch") {
      log.snapshot.push(url);
    }
    if (options.usgsStatus !== undefined) {
      return route.fulfill({ status: options.usgsStatus, body: "unavailable" });
    }
    return route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: png,
    });
  });
  return log;
}

async function mockDiscoveryApi(page: Page): Promise<{ geographicRequests: () => number }> {
  let geographic = 0;
  await page.route("**/api/v1/categories", (route) => route.fulfill({ json: CATEGORIES }));
  await page.route("**/api/v1/landmarks?**", (route) => {
    const url = new URL(route.request().url());
    const isGeographic = url.searchParams.has("bbox") || url.searchParams.has("near");
    if (isGeographic) geographic += 1;
    const items = isGeographic
      ? ITEMS
      : ITEMS.map(({ id, display_name, category }) => ({ id, display_name, category }));
    return route.fulfill({
      json: { items, page: 1, limit: 200, has_more: false, is_truncated: false },
    });
  });
  return { geographicRequests: () => geographic };
}

const urlParam = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

// ---------------------------------------------------------------------------
// 1. Mouse-wheel zoom (the discovery map; the other primary maps are in 2b)
// ---------------------------------------------------------------------------

test("wheel over the discovery map zooms toward the cursor without scrolling the page; outside the map the page scrolls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 }); // single-column layout: the page scrolls
  await interceptTiles(page);
  await mockDiscoveryApi(page);
  await page.goto("/?lat=35.90000&lng=-85.10000&zoom=8");
  await expect(page.locator(".leaflet-marker-icon")).toHaveCount(3);
  const map = page.locator(".leaflet-container");
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  const scrollBefore = await page.evaluate(() => window.scrollY);

  // Toward the cursor: zooming in near the map's right edge moves the centre east.
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => Number(urlParam(page, "zoom"))).toBeGreaterThan(8);
  await expect.poll(() => Number(urlParam(page, "lng"))).toBeGreaterThan(-85.1);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

  // Outside the map, the wheel scrolls the page as usual.
  const heading = page.getByRole("heading", { name: "Discover Landmarks" });
  const headingBox = (await heading.boundingBox())!;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(headingBox.x + 5, headingBox.y + 5);
  const zoomBefore = urlParam(page, "zoom");
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect(urlParam(page, "zoom")).toBe(zoomBefore);

  // Keyboard and the zoom buttons are unchanged.
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect.poll(() => urlParam(page, "zoom")).not.toBe(zoomBefore);
});

// ---------------------------------------------------------------------------
// 2. Selectable basemaps
// ---------------------------------------------------------------------------

test("switching basemaps keeps position, zoom, markers, and filters; loads only the selected provider; is keyboard operable and persists in the URL", async ({
  page,
}, testInfo) => {
  const tiles = await interceptTiles(page);
  const api = await mockDiscoveryApi(page);
  await page.goto("/?categories=falls&lat=35.90000&lng=-85.10000&zoom=9");
  await expect(page.locator(".leaflet-marker-icon")).toHaveCount(3);
  const selector = page.getByRole("group", { name: "Map style" });
  // Topographic is the default with no basemap parameter (refinement 2026-11-29).
  await expect(selector.getByRole("radio", { name: "Topographic" })).toBeChecked();
  expect(urlParam(page, "basemap")).toBeNull();
  await expect.poll(() => tiles.topo.length).toBeGreaterThan(0);
  await expect(page.locator(".leaflet-tile-pane img").first()).toHaveAttribute("src", /USGSTopo/);
  await expect(page.locator(".leaflet-control-attribution")).toContainText(
    "U.S. Geological Survey, The National Map",
  );
  expect(tiles.osm).toEqual([]); // only the selected basemap is requested
  expect(tiles.imagery).toEqual([]);
  for (const url of tiles.topo) expect(url).toMatch(/\/USGSTopo\/MapServer\/tile\/\d+\/\d+\/\d+$/);
  let searchesBefore = api.geographicRequests();
  const before = {
    lat: urlParam(page, "lat"),
    lng: urlParam(page, "lng"),
    zoom: urlParam(page, "zoom"),
  };

  // An explicit Street choice is written to the URL.
  await selector.getByRole("radio", { name: "Street" }).check();
  await expect.poll(() => urlParam(page, "basemap")).toBe("street");
  await expect.poll(() => tiles.osm.length).toBeGreaterThan(0);
  const topoAtSwitch = tiles.topo.length;
  expect({
    lat: urlParam(page, "lat"),
    lng: urlParam(page, "lng"),
    zoom: urlParam(page, "zoom"),
  }).toEqual(before);
  expect(urlParam(page, "categories")).toBe("falls");
  await expect(page.locator(".leaflet-marker-icon")).toHaveCount(3);
  await expect(page.locator(".leaflet-control-attribution")).toContainText("OpenStreetMap");
  expect(api.geographicRequests(), "switching never searches").toBe(searchesBefore);
  await page.reload();
  await expect(selector.getByRole("radio", { name: "Street" })).toBeChecked();
  await expect(page.locator(".leaflet-marker-icon")).toHaveCount(3);
  await page.waitForLoadState("networkidle");
  searchesBefore = api.geographicRequests(); // the reload's own search, then no more

  // Keyboard: arrow keys move the choice (one Tab stop).
  await selector.getByRole("radio", { name: "Street" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(selector.getByRole("radio", { name: "Satellite / Aerial" })).toBeChecked();
  await expect.poll(() => urlParam(page, "basemap")).toBe("imagery");
  await expect.poll(() => tiles.imagery.length).toBeGreaterThan(0);
  await expect(page.locator(".leaflet-control-attribution")).toContainText("Aerial imagery");
  await page.waitForLoadState("networkidle");
  expect(tiles.topo.length, "no Topographic tiles after switching away").toBe(topoAtSwitch);
  expect(api.geographicRequests(), "switching never searches").toBe(searchesBefore);

  // Accessibility of the state with the selector (serious/critical fail).
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  console.log(
    `[axe] basemap-selector: ${JSON.stringify(axe.violations.map((v) => [v.id, v.impact]))}`,
  );
  await testInfo.attach("axe-basemap-selector.json", {
    body: JSON.stringify(axe.violations, null, 2),
    contentType: "application/json",
  });
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual(
    [],
  );

  // The choice survives a reload; choosing the default removes the parameter;
  // an unknown value falls back to the Topographic default.
  await page.reload();
  await expect(page.getByRole("radio", { name: "Satellite / Aerial" })).toBeChecked();
  await page.getByRole("radio", { name: "Topographic" }).check();
  await expect.poll(() => urlParam(page, "basemap")).toBeNull();
  await page.goto("/?basemap=bogus");
  await expect(page.getByRole("radio", { name: "Topographic" })).toBeChecked();
});

// ---------------------------------------------------------------------------
// 2b. The same map behaviour on the profile, private trip, and shared trip maps
//     (map-consistency refinement 2026-11-29)
// ---------------------------------------------------------------------------

/** The highest tile zoom level currently shown in `map` (from the tile URLs). */
/**
 * The map zoom the shown tiles represent: the tile URL's zoom plus Leaflet's
 * upscaling. Beyond a layer's `maxNativeZoom` (16 for USGS), Leaflet keeps
 * requesting z16 tiles and scales their container (`scale(2)` at map zoom
 * 17), while Street has real z17 tiles, so the URL zoom alone differs between
 * layers at the same map zoom (seen in CI on Linux, where the wheel reached 17).
 */
async function shownTileZoom(map: ReturnType<Page["locator"]>): Promise<number> {
  const tiles = await map.locator(".leaflet-tile-pane img").evaluateAll((imgs) =>
    imgs.map((img) => {
      const level = img.closest<HTMLElement>(".leaflet-tile-container");
      const scale = /scale\(([\d.]+)\)/.exec(level?.style.transform ?? "")?.[1];
      return { src: img.getAttribute("src") ?? "", scale: scale ? parseFloat(scale) : 1 };
    }),
  );
  const zooms = tiles.map(({ src, scale }) => {
    const urlZoom = Number(
      /\/tile\/(\d+)\//.exec(src)?.[1] ?? /\/(\d+)\/\d+\/\d+\.png/.exec(src)?.[1] ?? NaN,
    );
    return urlZoom + Math.round(Math.log2(scale));
  });
  return Math.max(...zooms.filter((z) => Number.isFinite(z)));
}

async function checkPrimaryMap(
  page: Page,
  tiles: TileLog,
  map: ReturnType<Page["locator"]>,
  markerCount: number,
) {
  await page.setViewportSize({ width: 900, height: 700 }); // single column: the page scrolls
  // Default: USGS Topographic, its attribution, and the shared selector.
  await expect(map).toBeVisible();
  await expect(map.locator(".leaflet-tile-pane img").first()).toHaveAttribute("src", /USGSTopo/);
  await expect(map.locator(".leaflet-control-attribution")).toContainText(
    "U.S. Geological Survey, The National Map",
  );
  expect(tiles.osm, "Street tiles are not requested by default").toEqual([]);
  expect(tiles.imagery).toEqual([]);
  const selector = map.getByRole("group", { name: "Map style" });
  await expect(selector.getByRole("radio")).toHaveCount(3);
  await expect(selector.getByRole("radio", { name: "Topographic" })).toBeChecked();
  expect(new URL(page.url()).searchParams.get("basemap")).toBeNull();
  await expect(map.locator(".leaflet-marker-icon, path.leaflet-interactive")).toHaveCount(
    markerCount,
  );

  // Wheel over the map zooms toward the cursor without scrolling the page.
  const container = map.locator(".leaflet-container");
  await container.scrollIntoViewIfNeeded();
  const box = (await container.boundingBox())!;
  const zoomBefore = await shownTileZoom(map);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => shownTileZoom(map)).toBeGreaterThan(zoomBefore);
  // Let the wheel zoom finish (no animation, the same zoom twice 300 ms apart)
  // before measuring positions.
  await expect(container).not.toHaveClass(/leaflet-zoom-anim/);
  await expect
    .poll(async () => {
      const first = await shownTileZoom(map);
      await page.waitForTimeout(300);
      return (await shownTileZoom(map)) === first;
    })
    .toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

  // Switching keeps the position, zoom, and markers; only the tiles change.
  const markerBox = await map
    .locator(".leaflet-marker-icon, path.leaflet-interactive")
    .first()
    .boundingBox();
  const zoomAtSwitch = await shownTileZoom(map);
  await selector.getByRole("radio", { name: "Street" }).check();
  await expect.poll(() => new URL(page.url()).searchParams.get("basemap")).toBe("street");
  await expect(map.locator(".leaflet-control-attribution")).toContainText("OpenStreetMap");
  await expect.poll(() => tiles.osm.length).toBeGreaterThan(0);
  expect(await shownTileZoom(map)).toBe(zoomAtSwitch);
  await expect(map.locator(".leaflet-marker-icon, path.leaflet-interactive")).toHaveCount(
    markerCount,
  );
  expect(
    await map.locator(".leaflet-marker-icon, path.leaflet-interactive").first().boundingBox(),
  ).toEqual(markerBox);

  // Keyboard: arrow keys move the choice.
  await selector.getByRole("radio", { name: "Street" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(selector.getByRole("radio", { name: "Satellite / Aerial" })).toBeChecked();
  await expect(map.locator(".leaflet-control-attribution")).toContainText("Aerial imagery");

  // Outside the map, the wheel scrolls the page.
  await page.evaluate(() => window.scrollTo(0, 0));
  const heading = page.getByRole("heading", { level: 2 }).first();
  const headingBox = (await heading.boundingBox())!;
  await page.mouse.move(headingBox.x + 5, headingBox.y + 5);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  // The choice survives a reload; the axe scan has no serious violations.
  await page.reload();
  await expect(
    map
      .getByRole("group", { name: "Map style" })
      .getByRole("radio", { name: "Satellite / Aerial" }),
  ).toBeChecked();
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual(
    [],
  );
}

test("the selector's legend sits on the selector's own background, and the floating Discover actions never cover the selector (1024–1440 px)", async ({
  page,
}) => {
  await interceptTiles(page);
  await mockDiscoveryApi(page);
  // Both the platform's own font and a deliberately wide one (Verdana on
  // Windows and macOS, DejaVu Sans on Linux), since button and selector widths
  // follow the device's font.
  for (const [width, wideFont] of [1024, 1150, 1200, 1216, 1280, 1440].flatMap((w) => [
    [w, false] as const,
    [w, true] as const,
  ])) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/?lat=35.90000&lng=-85.10000&zoom=9");
    if (wideFont) {
      await page.addStyleTag({
        content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }',
      });
    }
    const at = `${width}px${wideFont ? ", wide font" : ""}`;
    if (wideFont) {
      // The style must really apply (a Content Security Policy could block it).
      expect(
        await page.getByRole("button", { name: "Near me", exact: true }).evaluate((el) => {
          return getComputedStyle(el).fontFamily;
        }),
      ).toMatch(/Verdana/);
    }
    const selector = page.getByRole("group", { name: "Map style" });
    await expect(selector).toBeVisible();
    await expect(page.locator(".leaflet-marker-icon")).not.toHaveCount(0); // results loaded
    // Manual contrast review 2026-11-30: a straddling legend sat over the tiles.
    await expect
      .poll(
        async () => {
          const box = (await selector.boundingBox())!;
          return (await selector.locator("legend").boundingBox())!.y > box.y;
        },
        { message: `legend inside the box at ${at}` },
      )
      .toBe(true);
    // The settled layout is checked (polled), not a frame taken while the page loads.
    for (const name of ["Find near map center", "Near me"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      await expect
        .poll(
          async () => {
            const box = (await selector.boundingBox())!;
            const b = (await button.boundingBox())!;
            return (
              b.x < box.x + box.width &&
              b.x + b.width > box.x &&
              b.y < box.y + box.height &&
              b.y + b.height > box.y
            );
          },
          { message: `"${name}" overlaps the selector at ${at}` },
        )
        .toBe(false);
    }
  }
});

test("[real] the landmark profile map: Topographic default, the shared selector, wheel zoom, and switching that keeps the map", async ({
  page,
  trips,
}) => {
  const tiles = await interceptTiles(page);
  await page.goto(`/landmarks/${trips.public.id}`);
  const map = page.getByRole("region", {
    name: `Map showing the location of ${trips.public.displayName}`,
  });
  await checkPrimaryMap(page, tiles, map, 1);
});

test("[real] the private trip map: Topographic default, the shared selector, wheel zoom, and switching that keeps the map", async ({
  page,
  trips,
}) => {
  const tiles = await interceptTiles(page);
  await trips.signUpAndIn(page.request);
  const tripId = await createTrip(page.request, "Consistency trip", [
    trips.stops[0].id,
    trips.stops[1].id,
  ]);
  await page.goto(`/trips/${tripId}`);
  const map = page.getByRole("region", { name: "Map of the trip's available stops" });
  await checkPrimaryMap(page, tiles, map, 2);
});

test("[real] the shared trip map: Topographic default, the shared selector, wheel zoom, and switching that keeps the map and the token in the path", async ({
  page,
  browser,
  trips,
}) => {
  await trips.signUpAndIn(page.request);
  const tripId = await createTrip(page.request, "Shared consistency trip", [
    trips.stops[0].id,
    trips.stops[1].id,
  ]);
  const shared = await page.request.post(`/api/v1/trips/${tripId}/share`, {
    headers: { Origin: ORIGIN },
    data: {},
  });
  expect(shared.status()).toBe(200);
  const shareUrl = ((await shared.json()) as { share_url: string }).share_url;
  const sharedPathname = new URL(shareUrl).pathname;

  const context = await browser.newContext(); // signed out
  const anon = await context.newPage();
  const tiles = await interceptTiles(anon);
  await anon.goto(sharedPathname);
  const map = anon.getByRole("region", { name: "Map of the trip's available stops" });
  await checkPrimaryMap(anon, tiles, map, 2);
  expect(new URL(anon.url()).pathname).toBe(sharedPathname);
  await context.close();
});

// ---------------------------------------------------------------------------
// 3. Static offline topographic overview images
// ---------------------------------------------------------------------------

async function openSignedIn(page: Page, email: string) {
  await page.goto("/");
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  await expect.poll(async () => (await readOfflineState(page)).marker).not.toBeNull();
}

async function saveCopy(page: Page, path: string, name: string) {
  await page.goto(path);
  const group = page.getByRole("group", { name: `Offline copy of ${name}` });
  await group.getByRole("button", { name: "Save for offline" }).click();
  await expect(group.getByRole("status")).toContainText("Saved for offline.");
}

async function createTrip(request: APIRequestContext, name: string, landmarkIds: string[]) {
  const created = await request.post("/api/v1/trips", {
    headers: { Origin: ORIGIN },
    data: { name },
  });
  expect(created.status()).toBe(201);
  const tripId = ((await created.json()) as { trip: { id: string } }).trip.id;
  for (const id of landmarkIds) {
    const added = await request.post(`/api/v1/trips/${tripId}/stops`, {
      headers: { Origin: ORIGIN },
      data: { landmark_id: id },
    });
    expect(added.status()).toBe(201);
  }
  return tripId;
}

interface StoredImageInfo {
  kind: string;
  item_id: string;
  provider: string;
  media_type: string;
  width: number;
  height: number;
  bytes: number;
  decoded: { width: number; height: number };
  /** The pixel at (10, 10): a tile, never a marker or the attribution. */
  corner: [number, number, number];
  counts: { marker: number; badge: number; stripLight: number; stripDark: number };
}

/** READ-ONLY: every stored overview image, decoded in the page with pixel statistics. */
async function storedImages(page: Page): Promise<StoredImageInfo[]> {
  return page.evaluate(
    async ({ marker, badge }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("tnle-offline-data");
        request.onupgradeneeded = () => request.transaction?.abort();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error("open"));
      });
      if (![...db.objectStoreNames].includes("map_images")) {
        db.close();
        return [];
      }
      const records = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const request = db.transaction("map_images").objectStore("map_images").getAll();
        request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
        request.onerror = () => reject(new Error("getAll"));
      });
      db.close();
      const close = (r: number, g: number, b: number, rgb: number[]) =>
        Math.abs(r - rgb[0]!) + Math.abs(g - rgb[1]!) + Math.abs(b - rgb[2]!) < 90;
      const out = [];
      for (const record of records) {
        const bytes = record.bytes as ArrayBuffer;
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(bitmap, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let markerCount = 0;
        let badgeCount = 0;
        let stripLight = 0;
        let stripDark = 0;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
          if (close(r, g, b, marker)) markerCount++;
          if (close(r, g, b, badge)) badgeCount++;
          const y = Math.floor(i / 4 / canvas.width);
          if (y >= canvas.height - 18) {
            if (r > 220 && g > 220 && b > 220) stripLight++;
            if (r < 90 && g < 90 && b < 90) stripDark++;
          }
        }
        out.push({
          kind: String(record.kind),
          item_id: String(record.item_id),
          provider: String(record.provider),
          media_type: String(record.media_type),
          width: Number(record.width),
          height: Number(record.height),
          bytes: bytes.byteLength,
          decoded: { width: bitmap.width, height: bitmap.height },
          corner: [
            data[4 * (10 * canvas.width + 10)]!,
            data[4 * (10 * canvas.width + 10) + 1]!,
            data[4 * (10 * canvas.width + 10) + 2]!,
          ] as [number, number, number],
          counts: { marker: markerCount, badge: badgeCount, stripLight, stripDark },
        });
      }
      return out;
    },
    { marker: MARKER_RGB, badge: BADGE_RGB },
  );
}

test("[real] saving a landmark composes ONE USGSTopo overview image with its marker and attribution drawn in; the offline view shows it", async ({
  page,
  trips,
}) => {
  const tiles = await interceptTiles(page);
  const email = await trips.signUpAndIn(page.request);
  await openSignedIn(page, email);
  await saveCopy(page, `/landmarks/${trips.public.id}`, trips.public.displayName);

  await expect.poll(async () => (await storedImages(page)).length, { timeout: 15_000 }).toBe(1);
  const [image] = await storedImages(page);
  expect(image).toMatchObject({
    kind: "landmark",
    item_id: trips.public.id,
    provider: "usgs-topo",
    media_type: "image/jpeg",
    width: 640,
    height: 400,
    decoded: { width: 640, height: 400 },
  });
  expect(image!.bytes).toBeLessThan(1_000_000);
  // Tiles drawn (corner is the tile colour), the marker drawn, and the attribution strip drawn.
  image!.corner.forEach((c, i) => expect(Math.abs(c - TILE_RGB[i]!)).toBeLessThan(30));
  expect(image!.counts.marker).toBeGreaterThan(100);
  expect(image!.counts.stripLight).toBeGreaterThan(5000);
  expect(image!.counts.stripDark).toBeGreaterThan(50);
  // The image fetched only USGSTopo at zoom 16, at most 12 tiles; never imagery.
  // (The profile page's own map also shows USGSTopo tiles, as <img> requests.)
  expect(tiles.imagery).toEqual([]);
  expect(tiles.snapshot.length).toBeGreaterThan(0);
  expect(tiles.snapshot.length).toBeLessThanOrEqual(12);
  for (const url of tiles.snapshot) {
    expect(url).toMatch(/\/USGSTopo\/MapServer\/tile\/16\/\d+\/\d+$/);
  }

  await page.goto(`/offline/landmarks/${trips.public.id}`);
  const img = page.getByRole("img", {
    name: `Topographic overview of the area around ${trips.public.displayName}, with its saved location marked.`,
  });
  await expect(img).toBeVisible();
  await expect(page.getByText("Map: U.S. Geological Survey, The National Map")).toBeVisible();
  await expect(page.locator(".leaflet-container")).toHaveCount(0); // never an interactive map
});

test("[real] a trip image shows numbered badges; when one of its stops becomes restricted, the trip's image is removed with the trip's partial invalidation", async ({
  page,
  trips,
}) => {
  const tiles = await interceptTiles(page);
  const email = await trips.signUpAndIn(page.request);
  // Marker clipping is prevented by measuring each trip's badges in the
  // device's font (`markerPadding`, unit-tested with narrow and wide fonts).
  const tripId = await createTrip(page.request, "Overview trip", [
    trips.stops[0].id,
    trips.hidden.id,
    trips.stops[2].id,
    trips.stops[3].id, // same point as stops[2] → one grouped badge
  ]);
  await openSignedIn(page, email);
  await saveCopy(page, `/landmarks/${trips.hidden.id}`, trips.hidden.displayName);
  // The image is made in the background after the save; a full page load
  // (page.goto) would end that work, leaving the copy without an image
  // (OFF-IMG-2), so wait for it before navigating.
  await expect.poll(async () => (await storedImages(page)).length, { timeout: 15_000 }).toBe(1);
  await saveCopy(page, `/trips/${tripId}`, "Overview trip");
  await expect.poll(async () => (await storedImages(page)).length, { timeout: 15_000 }).toBe(2);
  const tripImage = (await storedImages(page)).find((i) => i.kind === "trip")!;
  expect(tripImage.item_id).toBe(tripId);
  expect(tripImage.counts.badge, "numbered stop badges are drawn").toBeGreaterThan(300);
  // Both images together stay within 12 tiles each, USGSTopo only, zoom 9–16.
  expect(tiles.imagery).toEqual([]);
  expect(tiles.snapshot.length).toBeLessThanOrEqual(24);
  for (const url of tiles.snapshot) {
    const zoom = Number(/\/USGSTopo\/MapServer\/tile\/(\d+)\//.exec(url)?.[1]);
    expect(zoom).toBeGreaterThanOrEqual(9);
    expect(zoom).toBeLessThanOrEqual(16);
  }

  await page.goto(`/offline/trips/${tripId}`);
  await expect(
    page.getByRole("img", {
      name: "Topographic overview of Overview trip, with its available stops marked by their stop numbers.",
    }),
  ).toBeVisible();

  // The stop becomes restricted on the server; refreshing the LANDMARK copy
  // records it and partially invalidates the saved trip in the same commit.
  await trips.makeHiddenSensitive();
  await page.goto(`/offline/landmarks/${trips.hidden.id}`);
  await page
    .getByRole("group", { name: `Offline copy of ${trips.hidden.displayName}` })
    .getByRole("button", { name: "Refresh offline copy" })
    .click();
  await expect(page.getByText(/No longer available — recorded/).first()).toBeVisible();
  await expect.poll(async () => (await storedImages(page)).length).toBe(0);

  await page.goto(`/offline/trips/${tripId}`);
  await expect(page.getByText("This stop is no longer available.")).toBeVisible();
  await expect(
    page.getByText("No topographic overview image is stored with this copy."),
  ).toBeVisible();
  await expect(page.getByRole("img")).toHaveCount(0);
});

test("[real] when USGS fails, saving still succeeds and the copy says no overview image is stored", async ({
  page,
  trips,
}) => {
  const tiles = await interceptTiles(page, { usgsStatus: 503 });
  const email = await trips.signUpAndIn(page.request);
  await openSignedIn(page, email);
  await saveCopy(page, `/landmarks/${trips.public.id}`, trips.public.displayName);
  await expect.poll(() => tiles.snapshot.length).toBeGreaterThan(0); // it was attempted
  await page.goto(`/offline/landmarks/${trips.public.id}`);
  await expect(page.getByRole("heading", { name: trips.public.displayName })).toBeVisible();
  await expect(page.getByText(/Latitude/)).toBeVisible();
  await expect(
    page.getByText("No topographic overview image is stored with this copy."),
  ).toBeVisible();
  expect(await storedImages(page)).toEqual([]);
});
