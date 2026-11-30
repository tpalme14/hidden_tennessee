import type { TripStop } from "../api/trips";
import { USGS_TOPO_CREDIT, USGS_TOPO_URL } from "../map/tile-config";
import { tripMapMarkers, tripMarkerBadge } from "../trips/tripMapMarkers";
import {
  MAP_IMAGE_HEIGHT,
  MAP_IMAGE_MAX_BYTES,
  MAP_IMAGE_WIDTH,
  type StoredAvailableLandmark,
  type StoredAvailableTrip,
} from "./records";

/**
 * Static topographic overview images (M07-MAP; Specification 6 §7.5,
 * OFF-IMG-1/2; ADR-004 amendment 2026-11-29, decisions MAP-1 and MAP-6).
 *
 * One 640×400 JPEG per saved copy, composed in the browser from at most 12
 * USGS The National Map `USGSTopo` tiles (public domain) — ALWAYS that
 * service, whatever basemap is selected online. Nothing else is stored: tiles
 * are drawn and discarded, no Cache Storage or service worker is involved,
 * nothing is prefetched, and only an explicit save or refresh calls this.
 *
 * The geometry below is pure (unit-tested); `createBrowserMapImageGenerator`
 * is the only part that touches the network or a canvas. Any failure yields
 * `null`: an image is optional and never blocks a save (OFF-IMG-2).
 */

export const TILE_SIZE = 256;
/**
 * Zoom 16 is USGSTopo's highest native level (the online maps' maxNativeZoom),
 * so the image never shows upscaled tiles. Refined 2026-11-30 (was 14).
 */
export const LANDMARK_ZOOM = 16;
export const TRIP_MIN_ZOOM = 9;
export const TRIP_MAX_ZOOM = 16;
/**
 * The minimum space kept around a trip's markers when choosing its zoom. The
 * browser generator widens it to the trip's actual widest badge as measured
 * in the device's font (`markerPadding`), so a marker inside the fitted frame
 * is never clipped by the image edge, whatever the font's width.
 */
export const TRIP_PADDING = 40;
export const MAX_TILES = 12;
export const GENERATION_TIMEOUT_MS = 8000;
export const ATTRIBUTION_STRIP = 20;
/** The marker font and outline width, shared with the drawing code below. */
export const BADGE_FONT = "bold 13px system-ui, sans-serif";
export const BADGE_OUTLINE = 3;

export interface GeneratedMapImage {
  bytes: ArrayBuffer;
  width: number;
  height: number;
}

/** Composes an image for a saved copy, or resolves `null` (never rejects). */
export type MapImageGenerator = (
  record: StoredAvailableLandmark | StoredAvailableTrip,
) => Promise<GeneratedMapImage | null>;

// ---------------------------------------------------------------------------
// Pure geometry (Web Mercator, as Leaflet and the tile services use)
// ---------------------------------------------------------------------------

export interface WorldPoint {
  x: number;
  y: number;
}

/** A point's pixel position in the whole world at `zoom`. */
export function project(latitude: number, longitude: number, zoom: number): WorldPoint {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI) / 180);
  return {
    x: ((longitude + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export interface Frame {
  zoom: number;
  /** World-pixel position of the image's top-left corner. */
  left: number;
  top: number;
}

export interface MarkerSpec {
  latitude: number;
  longitude: number;
  /** Badge text ("3", "2,3 +1"); `null` for a landmark's plain marker. */
  label: string | null;
}

export interface ImagePlan {
  frame: Frame;
  tiles: { x: number; y: number; dx: number; dy: number }[];
  markers: { x: number; y: number; label: string | null }[];
}

function centredFrame(center: WorldPoint, zoom: number): Frame {
  return {
    zoom,
    left: Math.round(center.x - MAP_IMAGE_WIDTH / 2),
    top: Math.round(center.y - MAP_IMAGE_HEIGHT / 2),
  };
}

/**
 * The zoom for a set of points: the largest in [9, 16] at which they all fit
 * inside the image with `padding` on every side and clear of the
 * attribution strip; zoom 9 when even that is too small (points outside the
 * frame are then simply not drawn — the stop list is authoritative). A single
 * point, or points at identical coordinates, use zoom 16. Very close points
 * also get zoom 16 and their markers may overlap (accepted limitation).
 */
export function tripZoom(
  points: readonly { latitude: number; longitude: number }[],
  padding: number = TRIP_PADDING,
): number {
  for (let zoom = TRIP_MAX_ZOOM; zoom > TRIP_MIN_ZOOM; zoom--) {
    const projected = points.map((p) => project(p.latitude, p.longitude, zoom));
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    if (
      width + 2 * padding <= MAP_IMAGE_WIDTH &&
      height + 2 * padding <= MAP_IMAGE_HEIGHT - ATTRIBUTION_STRIP
    ) {
      return zoom;
    }
  }
  return TRIP_MIN_ZOOM;
}

/** The tiles and marker positions for `markers` (at least one). Pure. */
export function planImage(markers: readonly MarkerSpec[], zoom: number): ImagePlan {
  const projected = markers.map((m) => project(m.latitude, m.longitude, zoom));
  const xs = projected.map((p) => p.x);
  const ys = projected.map((p) => p.y);
  const center = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    // Shift up by half the attribution strip so markers stay clear of it.
    y: (Math.min(...ys) + Math.max(...ys)) / 2 + ATTRIBUTION_STRIP / 2,
  };
  const frame = centredFrame(center, zoom);
  const limit = 2 ** zoom;
  const tiles: ImagePlan["tiles"] = [];
  const firstX = Math.floor(frame.left / TILE_SIZE);
  const lastX = Math.floor((frame.left + MAP_IMAGE_WIDTH - 1) / TILE_SIZE);
  const firstY = Math.floor(frame.top / TILE_SIZE);
  const lastY = Math.floor((frame.top + MAP_IMAGE_HEIGHT - 1) / TILE_SIZE);
  for (let y = firstY; y <= lastY; y++) {
    if (y < 0 || y >= limit) continue;
    for (let x = firstX; x <= lastX; x++) {
      if (x < 0 || x >= limit) continue;
      tiles.push({ x, y, dx: x * TILE_SIZE - frame.left, dy: y * TILE_SIZE - frame.top });
    }
  }
  if (tiles.length > MAX_TILES) throw new Error("tile plan exceeds the limit");
  return {
    frame,
    tiles,
    markers: markers.map((m, i) => ({
      x: projected[i]!.x - frame.left,
      y: projected[i]!.y - frame.top,
      label: m.label,
    })),
  };
}

/** The tile URL for the topographic service ({z}/{y}/{x} order). */
export function topoTileUrl(zoom: number, x: number, y: number): string {
  return USGS_TOPO_URL.replace("{z}", String(zoom))
    .replace("{y}", String(y))
    .replace("{x}", String(x));
}

/** A saved trip's available stops as the online trip map numbers and groups them. */
export function tripMarkerSpecs(trip: StoredAvailableTrip): MarkerSpec[] {
  const stops: TripStop[] = trip.stops.flatMap((s) =>
    s.is_available
      ? [
          {
            id: s.stop_id,
            position: s.position,
            is_available: true as const,
            distance_from_previous_miles: s.distance_from_previous_miles,
            landmark: s.landmark,
          },
        ]
      : [],
  );
  return tripMapMarkers(stops).map((marker) => ({
    latitude: marker.latitude,
    longitude: marker.longitude,
    label: tripMarkerBadge(marker),
  }));
}

/** A badge's width as `drawMarker` draws it, for a text width in pixels. */
export function badgeWidth(textWidth: number): number {
  return Math.max(22, textWidth + 12);
}

/**
 * The padding that keeps every one of `labels` fully inside the image: half
 * the widest badge plus its outline and a 2 px margin, never less than
 * `TRIP_PADDING`. `measure` returns a label's text width in the badge font.
 */
export function markerPadding(
  labels: readonly (string | null)[],
  measure: (text: string) => number,
): number {
  let widest = 0;
  for (const label of labels) {
    if (label !== null) widest = Math.max(widest, badgeWidth(measure(label)));
  }
  return Math.max(TRIP_PADDING, Math.ceil(widest / 2 + BADGE_OUTLINE / 2 + 2));
}

/** The plan for a saved copy, or `null` when there is nothing to depict. */
export function planFor(
  record: StoredAvailableLandmark | StoredAvailableTrip,
  padding: number = TRIP_PADDING,
): ImagePlan | null {
  if ("landmark_id" in record) {
    return planImage(
      [{ latitude: record.latitude, longitude: record.longitude, label: null }],
      LANDMARK_ZOOM,
    );
  }
  const markers = tripMarkerSpecs(record);
  if (markers.length === 0) return null;
  return planImage(markers, markers.length === 1 ? TRIP_MAX_ZOOM : tripZoom(markers, padding));
}

// ---------------------------------------------------------------------------
// Browser composition
// ---------------------------------------------------------------------------

const MARKER_FILL = "#b04a12"; // --ht-orange-600
const BADGE_FILL = "#1b3a2d"; // --ht-forest-800
const TEXT = "#1d2620"; // --ht-ink-900

function drawMarker(ctx: CanvasRenderingContext2D, x: number, y: number, label: string | null) {
  ctx.lineWidth = BADGE_OUTLINE;
  ctx.strokeStyle = "#ffffff";
  if (label === null) {
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fillStyle = MARKER_FILL;
    ctx.fill();
    ctx.stroke();
    return;
  }
  ctx.font = BADGE_FONT;
  const width = badgeWidth(ctx.measureText(label).width);
  const height = 22;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - height / 2, width, height, 11);
  ctx.fillStyle = BADGE_FILL;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y + 0.5);
}

function drawAttribution(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.fillRect(0, MAP_IMAGE_HEIGHT - ATTRIBUTION_STRIP, MAP_IMAGE_WIDTH, ATTRIBUTION_STRIP);
  ctx.fillStyle = TEXT;
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(USGS_TOPO_CREDIT, 6, MAP_IMAGE_HEIGHT - ATTRIBUTION_STRIP / 2);
}

async function fetchTile(
  fetchImpl: typeof fetch,
  url: string,
  signal: AbortSignal,
): Promise<ImageBitmap> {
  // Anonymous CORS request; the page's `strict-origin` referrer policy applies.
  const response = await fetchImpl(url, { mode: "cors", credentials: "omit", signal });
  if (!response.ok) throw new Error("tile request failed");
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) throw new Error("not an image");
  return createImageBitmap(blob);
}

/**
 * The browser generator, or `undefined` where the needed capabilities are
 * missing (then copies are simply saved without images). Every tile must load
 * within the time limit, or no image is made — never a partial one.
 */
export function createBrowserMapImageGenerator(
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): MapImageGenerator | undefined {
  if (
    typeof document === "undefined" ||
    typeof createImageBitmap !== "function" ||
    typeof fetch !== "function"
  ) {
    return undefined;
  }
  const fetchImpl = options.fetch ?? fetch.bind(globalThis);
  const timeoutMs = options.timeoutMs ?? GENERATION_TIMEOUT_MS;

  return async (record) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const bitmaps: ImageBitmap[] = [];
    try {
      const canvas = document.createElement("canvas");
      canvas.width = MAP_IMAGE_WIDTH;
      canvas.height = MAP_IMAGE_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (ctx === null || typeof ctx.roundRect !== "function") return null;
      // The margin follows this device's font, measured before the zoom is chosen.
      ctx.font = BADGE_FONT;
      const padding =
        "landmark_id" in record
          ? TRIP_PADDING
          : markerPadding(
              tripMarkerSpecs(record).map((m) => m.label),
              (text) => ctx.measureText(text).width,
            );
      const plan = planFor(record, padding);
      if (plan === null) return null;
      ctx.fillStyle = "#e9ecdb";
      ctx.fillRect(0, 0, MAP_IMAGE_WIDTH, MAP_IMAGE_HEIGHT);
      const loaded = await Promise.all(
        plan.tiles.map((t) =>
          fetchTile(fetchImpl, topoTileUrl(plan.frame.zoom, t.x, t.y), controller.signal),
        ),
      );
      bitmaps.push(...loaded);
      loaded.forEach((bitmap, i) => {
        const tile = plan.tiles[i]!;
        ctx.drawImage(bitmap, tile.dx, tile.dy, TILE_SIZE, TILE_SIZE);
      });
      for (const marker of plan.markers) drawMarker(ctx, marker.x, marker.y, marker.label);
      drawAttribution(ctx);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.8),
      );
      if (blob === null || controller.signal.aborted) return null;
      const bytes = await blob.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > MAP_IMAGE_MAX_BYTES) return null;
      return { bytes, width: MAP_IMAGE_WIDTH, height: MAP_IMAGE_HEIGHT };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      for (const bitmap of bitmaps) bitmap.close();
    }
  };
}
