import { describe, expect, it } from "vitest";
import {
  createBrowserMapImageGenerator,
  LANDMARK_ZOOM,
  MAX_TILES,
  planFor,
  planImage,
  project,
  topoTileUrl,
  TRIP_MAX_ZOOM,
  TRIP_MIN_ZOOM,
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

  it("a landmark image is centred on it at zoom 14, needs at most 12 tiles, and keeps the marker clear of the attribution", () => {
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

  it("trip zoom: close stops get 14, spread stops a lower zoom that fits, and very distant stops are clamped to 9", () => {
    const close = [
      { latitude: 35.61, longitude: -83.49 },
      { latitude: 35.62, longitude: -83.48 },
    ];
    expect(tripZoom(close)).toBe(TRIP_MAX_ZOOM);
    const spread = [
      { latitude: 35.6, longitude: -83.5 },
      { latitude: 35.9, longitude: -84.0 },
    ];
    const zoom = tripZoom(spread);
    expect(zoom).toBeLessThan(TRIP_MAX_ZOOM);
    expect(zoom).toBeGreaterThan(TRIP_MIN_ZOOM);
    const plan = planImage(
      spread.map((p) => ({ ...p, label: "1" })),
      zoom,
    );
    for (const m of plan.markers) {
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x).toBeLessThanOrEqual(640);
      expect(m.y).toBeGreaterThanOrEqual(0);
      expect(m.y).toBeLessThanOrEqual(380);
    }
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

  it("a trip with no available stops has nothing to depict; a single stop uses zoom 14", () => {
    expect(planFor(trip([stop(0, 0, 0, false)]))).toBeNull();
    expect(planFor(trip([stop(0, 35.61, -83.49)]))!.frame.zoom).toBe(TRIP_MAX_ZOOM);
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
