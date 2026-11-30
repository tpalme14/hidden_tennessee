import { describe, expect, it } from "vitest";
import {
  ATTRIBUTION_STRIP,
  createBrowserMapImageGenerator,
  LANDMARK_ZOOM,
  markerPadding,
  MAX_TILES,
  planFor,
  planImage,
  project,
  topoTileUrl,
  TRIP_MAX_ZOOM,
  TRIP_MIN_ZOOM,
  TRIP_PADDING,
  tripMarkerSpecs,
  tripZoom,
} from "./mapSnapshot";
import {
  mapImageFingerprint,
  validateStoredMapImage,
  type StoredAvailableLandmark,
  type StoredAvailableTrip,
  type StoredStop,
} from "./records";

/** M07-MAP — the overview image's pure geometry, record, and capability gate (Specification 6 §7.5). */

const owner = {
  schema_version: 1 as const,
  account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  lifecycle_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};
const T = "2026-11-29T10:00:00.000Z";

const landmark: StoredAvailableLandmark = {
  ...owner,
  revision: 3,
  landmark_id: "11111111-1111-4111-8111-111111111111",
  status: "available",
  display_name: "Example Falls",
  category: "falls",
  latitude: 35.6118,
  longitude: -83.4895,
  saved_at: T,
};

function stop(position: number, lat: number, lng: number, available = true): StoredStop {
  const stop_id = `33333333-3333-4333-8333-${String(position).padStart(12, "0")}`;
  const id = `44444444-4444-4444-8444-${String(position).padStart(12, "0")}`;
  return available
    ? {
        stop_id,
        position,
        is_available: true,
        distance_from_previous_miles: null,
        landmark: {
          id,
          display_name: `Stop ${position}`,
          category: "peak",
          latitude: lat,
          longitude: lng,
        },
      }
    : {
        stop_id,
        position,
        is_available: false,
        distance_from_previous_miles: null,
        landmark: { id, is_available: false },
      };
}

function trip(stops: StoredStop[]): StoredAvailableTrip {
  return {
    ...owner,
    revision: 2,
    trip_id: "22222222-2222-4222-8222-22222222222a",
    status: "available",
    name: "Weekend trip",
    stops,
    distance_summary: null,
    distance_summary_state: "invalidated",
    saved_at: T,
  };
}

type Point = { latitude: number; longitude: number };
const labelled = (p: Point) => ({ ...p, label: "10,11 +14" });

/** The spec's fit rule: the points' extent plus padding on both sides fits the image above the strip. */
function fits(points: readonly Point[], zoom: number): boolean {
  const xs = points.map((p) => project(p.latitude, p.longitude, zoom).x);
  const ys = points.map((p) => project(p.latitude, p.longitude, zoom).y);
  return (
    Math.max(...xs) - Math.min(...xs) + 2 * TRIP_PADDING <= 640 &&
    Math.max(...ys) - Math.min(...ys) + 2 * TRIP_PADDING <= 400 - ATTRIBUTION_STRIP
  );
}

/** Every marker centre is at least TRIP_PADDING from each edge and from the attribution strip (±0.5 px frame rounding). */
function expectPadded(plan: ReturnType<typeof planImage>) {
  for (const m of plan.markers) {
    expect(m.x).toBeGreaterThanOrEqual(TRIP_PADDING - 0.5);
    expect(m.x).toBeLessThanOrEqual(640 - TRIP_PADDING + 0.5);
    expect(m.y).toBeGreaterThanOrEqual(TRIP_PADDING - 0.5);
    expect(m.y).toBeLessThanOrEqual(400 - ATTRIBUTION_STRIP - TRIP_PADDING + 0.5);
  }
  expect(plan.tiles.length).toBeLessThanOrEqual(MAX_TILES);
}

describe("geometry", () => {
  it("projects like Leaflet's Web Mercator (the origin tile and Tennessee)", () => {
    expect(project(0, 0, 0)).toEqual({ x: 128, y: 128 });
    // Independent check with the standard slippy-map formula, y = (1 − ln(tan φ + sec φ)/π)/2 · 2^z.
    const lat = (35.6118 * Math.PI) / 180;
    const tileY = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * 2 ** 12;
    const tileX = ((-83.4895 + 180) / 360) * 2 ** 12;
    const p = project(35.6118, -83.4895, 12);
    expect(p.x / 256).toBeCloseTo(tileX, 9);
    expect(p.y / 256).toBeCloseTo(tileY, 9);
    expect(Math.floor(p.x / 256)).toBe(1098);
  });

  it("a landmark image is centred on it at zoom 16, needs at most 12 tiles, and keeps the marker clear of the attribution", () => {
    expect(LANDMARK_ZOOM).toBe(16);
    const plan = planFor(landmark)!;
    expect(plan.frame.zoom).toBe(LANDMARK_ZOOM);
    expect(plan.tiles.length).toBeGreaterThan(0);
    expect(plan.tiles.length).toBeLessThanOrEqual(MAX_TILES);
    expect(plan.markers).toEqual([
      { x: expect.closeTo(320, 0), y: expect.closeTo(190, 0), label: null },
    ]);
    // The tiles cover the whole image.
    for (const tile of plan.tiles) {
      expect(tile.dx).toBeGreaterThan(-256);
      expect(tile.dy).toBeGreaterThan(-256);
      expect(tile.dx).toBeLessThan(640);
      expect(tile.dy).toBeLessThan(400);
    }
  });

  it("trip zoom range is 9 to 16 (USGSTopo's highest native level)", () => {
    expect(TRIP_MIN_ZOOM).toBe(9);
    expect(TRIP_MAX_ZOOM).toBe(16);
  });

  it("closely spaced stops (about 300 m apart) get zoom 16, with every marker padded inside the image", () => {
    const close = [
      { latitude: 35.611, longitude: -83.49 },
      { latitude: 35.613, longitude: -83.488 },
    ];
    expect(tripZoom(close)).toBe(16);
    expectPadded(planImage(close.map(labelled), 16));
  });

  it("stops about 1.4 km apart no longer fit at 16, so the highest zoom that fits (15) is chosen", () => {
    const pair = [
      { latitude: 35.6, longitude: -83.5 },
      { latitude: 35.6, longitude: -83.485 },
    ];
    const zoom = tripZoom(pair);
    expect(zoom).toBe(15);
    expect(fits(pair, zoom)).toBe(true);
    expect(fits(pair, zoom + 1)).toBe(false);
  });

  it("for many stop layouts the chosen zoom is the HIGHEST that fits, and markers clear the edges and the attribution strip", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 300; n++) {
      const spread = 10 ** (-3.5 + random() * 3.5); // ~30 m to ~100 km
      const count = 2 + Math.floor(random() * 24);
      const base = { latitude: 35 + random() * 1.5, longitude: -90 + random() * 8 };
      const points = Array.from({ length: count }, () => ({
        latitude: base.latitude + random() * spread,
        longitude: base.longitude + random() * spread,
      }));
      const zoom = tripZoom(points);
      expect(zoom).toBeGreaterThanOrEqual(TRIP_MIN_ZOOM);
      expect(zoom).toBeLessThanOrEqual(TRIP_MAX_ZOOM);
      if (zoom < TRIP_MAX_ZOOM) expect(fits(points, zoom + 1)).toBe(false);
      if (fits(points, zoom)) expectPadded(planImage(points.map(labelled), zoom));
      else expect(zoom).toBe(TRIP_MIN_ZOOM);
    }
  });

  it("the marker margin follows the device font: 40 px for narrow fonts, wider for wide fonts, so badges are never clipped", () => {
    // Narrow font (about Segoe UI bold 13 px: "10,11 +14" ≈ 61 px): the 40 px minimum applies.
    expect(markerPadding(["1", "10,11 +14"], (t) => t.length * 6.5)).toBe(40);
    // Wide font (about DejaVu Sans / Verdana bold 13 px: ≈ 76–82 px): half of 94 + 1.5 + 2 → 51.
    const wide = markerPadding(["1", "10,11 +14"], (t) => t.length * 9.1);
    expect(wide).toBe(Math.ceil((9 * 9.1 + 12) / 2 + 1.5 + 2));
    expect(wide).toBeGreaterThan(40);
    // A landmark-style null label never widens the margin.
    expect(markerPadding([null], () => 500)).toBe(40);
    // With the wider margin, the chosen zoom keeps every badge's full width inside the image.
    const pair = [
      { latitude: 35.6, longitude: -83.5 },
      { latitude: 35.6, longitude: -83.4925 },
    ];
    const zoom = tripZoom(pair, wide);
    const plan = planImage(pair.map(labelled), zoom);
    const halfBadge = (9 * 9.1 + 12) / 2 + 1.5;
    for (const m of plan.markers) {
      expect(m.x - halfBadge).toBeGreaterThanOrEqual(0);
      expect(m.x + halfBadge).toBeLessThanOrEqual(640);
    }
    expect(zoom).toBeLessThanOrEqual(tripZoom(pair)); // a wider margin never zooms in further
  });

  it("widely dispersed stops (across the state) are clamped to zoom 9 within the tile limit", () => {
    const acrossTheState = [
      { latitude: 35.1, longitude: -90.0 },
      { latitude: 36.5, longitude: -82.0 },
    ];
    expect(tripZoom(acrossTheState)).toBe(TRIP_MIN_ZOOM);
    expect(
      planImage(
        acrossTheState.map((p) => ({ ...p, label: "1" })),
        TRIP_MIN_ZOOM,
      ).tiles.length,
    ).toBeLessThanOrEqual(MAX_TILES);
  });

  it("trip markers: only AVAILABLE stops, numbered by position (gaps kept), shared locations grouped as on the online map", () => {
    const specs = tripMarkerSpecs(
      trip([
        stop(0, 35.61, -83.49),
        stop(1, 0, 0, false), // unavailable: never drawn
        stop(2, 35.62, -83.48),
        stop(3, 35.62, -83.48), // same location as stop 3 → one badge "3,4"
      ]),
    );
    expect(specs).toEqual([
      { latitude: 35.61, longitude: -83.49, label: "1" },
      { latitude: 35.62, longitude: -83.48, label: "3,4" },
    ]);
  });

  it("a trip with no available stops has nothing to depict; a single stop uses zoom 16, centred", () => {
    expect(planFor(trip([stop(0, 0, 0, false)]))).toBeNull();
    const single = planFor(trip([stop(0, 35.61, -83.49)]))!;
    expect(single.frame.zoom).toBe(16);
    expect(single.markers).toEqual([
      { x: expect.closeTo(320, 0), y: expect.closeTo(190, 0), label: "1" },
    ]);
  });

  it("stops at identical coordinates share one badge and use zoom 16", () => {
    const plan = planFor(
      trip([stop(0, 35.61, -83.49), stop(1, 35.61, -83.49), stop(2, 35.61, -83.49)]),
    )!;
    expect(plan.frame.zoom).toBe(16);
    expect(plan.markers).toEqual([
      { x: expect.closeTo(320, 0), y: expect.closeTo(190, 0), label: "1,2 +1" },
    ]);
  });

  it("extremely close but distinct stops stay separate markers at zoom 16 and may overlap (accepted limitation)", () => {
    const plan = planFor(trip([stop(0, 35.61, -83.49), stop(1, 35.61001, -83.49001)]))!;
    expect(plan.frame.zoom).toBe(16);
    expect(plan.markers.map((m) => m.label)).toEqual(["1", "2"]);
    const [a, b] = plan.markers;
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeLessThan(22); // badges overlap
  });

  it("every frame position at every zoom from 9 to 16 needs at most 12 tiles (640×400 spans ≤ 4×3 tiles)", () => {
    for (let zoom = TRIP_MIN_ZOOM; zoom <= TRIP_MAX_ZOOM; zoom++) {
      for (let i = 0; i < 64; i++) {
        const point = { latitude: 35.6 + i * 0.00037, longitude: -83.5 + i * 0.00053 };
        const plan = planImage([{ ...point, label: null }], zoom);
        expect(plan.tiles.length).toBeLessThanOrEqual(MAX_TILES);
        expect(new Set(plan.tiles.map((t) => `${t.x}/${t.y}`)).size).toBe(plan.tiles.length);
      }
    }
  });

  it("tiles always come from USGSTopo on basemap.nationalmap.gov, in {z}/{y}/{x} order", () => {
    const url = new URL(topoTileUrl(14, 4392, 6456));
    expect(url.origin).toBe("https://basemap.nationalmap.gov");
    expect(url.pathname).toBe("/arcgis/rest/services/USGSTopo/MapServer/tile/14/6456/4392");
  });
});

describe("the stored image record", () => {
  const valid = {
    ...owner,
    kind: "landmark",
    item_id: landmark.landmark_id,
    revision: 3,
    fingerprint: mapImageFingerprint(landmark)!,
    provider: "usgs-topo",
    media_type: "image/jpeg",
    width: 640,
    height: 400,
    created_at: T,
    bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xdb]).buffer,
  };

  it("accepts exactly the allowlisted shape and rejects anything else (reason codes only)", () => {
    expect(validateStoredMapImage(valid).ok).toBe(true);
    expect(validateStoredMapImage({ ...valid, extra: 1 })).toEqual({
      ok: false,
      reason: "unknown-or-missing-field",
    });
    expect(validateStoredMapImage({ ...valid, provider: "osm" })).toEqual({
      ok: false,
      reason: "value",
    });
    expect(validateStoredMapImage({ ...valid, width: 641 })).toEqual({
      ok: false,
      reason: "value",
    });
    expect(
      validateStoredMapImage({ ...valid, bytes: new Uint8Array([0x89, 0x50, 0x4e]).buffer }),
    ).toEqual({
      ok: false,
      reason: "value",
    });
    expect(validateStoredMapImage({ ...valid, bytes: "ffd8ff" })).toEqual({
      ok: false,
      reason: "value",
    });
    expect(validateStoredMapImage({ ...valid, kind: "region" })).toEqual({
      ok: false,
      reason: "status",
    });
  });

  it("the fingerprint changes whenever the depicted coordinates or available stops change", () => {
    expect(mapImageFingerprint(landmark)).toBe("L|35.6118,-83.4895");
    expect(mapImageFingerprint({ ...landmark, latitude: 35.6119 })).not.toBe(
      mapImageFingerprint(landmark),
    );
    const a = trip([stop(0, 35.61, -83.49), stop(1, 35.62, -83.48)]);
    const invalidated = trip([stop(0, 35.61, -83.49), stop(1, 0, 0, false)]);
    expect(mapImageFingerprint(a)).not.toBe(mapImageFingerprint(invalidated));
    expect(mapImageFingerprint(trip([stop(0, 0, 0, false)]))).toBeNull();
  });
});

describe("capabilities", () => {
  it("jsdom lacks createImageBitmap, so no generator is created and no request is made (copies are saved without images)", () => {
    expect(typeof createImageBitmap).toBe("undefined");
    expect(createBrowserMapImageGenerator()).toBeUndefined();
  });
});
