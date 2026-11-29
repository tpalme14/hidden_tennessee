import type { LatLngBoundsExpression } from "leaflet";

/**
 * Tennessee-wide initial viewport (M02-T02). Mirrors the bounding envelope
 * already established and verified in `backend/src/import/validation.ts`
 * (`TN_WARNING_ENVELOPE`, confirmed against all 1,693 real GPX records in
 * M01-T01: a generous Tennessee-wide extent covering every real landmark,
 * including the 3 near-border out-of-state ones, with margin). The value is
 * duplicated here rather than imported — the frontend and backend are
 * separate workspaces/runtimes, and this is a small, stable geographic
 * constant, not shared application logic.
 */
export const TENNESSEE_BOUNDS: LatLngBoundsExpression = [
  [34.8, -90.3], // southwest: [minLat, minLng]
  [36.7, -81.6], // northeast: [maxLat, maxLng]
];

/**
 * Online map tiles (M02-T02; production provider approved by the ADR-004
 * amendment of 2026-11-28, developer decision Z9): the OpenStreetMap standard
 * tile service, for low-volume personal and public use under the OSM
 * Foundation Tile Usage Policy — visible attribution, a Referer (the app's
 * `strict-origin` policy), HTTPS, viewport tiles only, browser caching
 * honoured. No offline storage, prefetching, bulk download, or service-worker
 * tile caching (FR-14 deferred; see the PWA's cache exclusions).
 *
 * The URL is the policy's canonical single host (the older `{s}.` subdomain
 * form is no longer used).
 */
export const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const DEFAULT_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Narrow BUILD-TIME provider configuration (Z9): `VITE_TILE_URL` and
 * `VITE_TILE_ATTRIBUTION` may name another raster provider (for example the
 * documented Stadia Maps fallback, after its eligibility is verified). Both
 * are validated; anything unexpected falls back to the defaults above, so a
 * bad build setting can never remove the attribution or load tiles over HTTP.
 * There is no runtime or automatic fallback between providers.
 * - URL: `https://`, with `{z}`, `{x}`, and `{y}`, and only the placeholders
 *   Leaflet substitutes (`{s}`, `{r}`, `{z}`, `{x}`, `{y}`).
 * - Attribution: must credit OpenStreetMap (both approved candidates serve
 *   OpenStreetMap data); plain text, `&copy;`, and `<a href="https://…">`
 *   links only — no other markup, because Leaflet renders it as HTML.
 */
export function resolveTileConfig(env: {
  VITE_TILE_URL?: string;
  VITE_TILE_ATTRIBUTION?: string;
}): {
  url: string;
  attribution: string;
} {
  const url = env.VITE_TILE_URL?.trim();
  const attribution = env.VITE_TILE_ATTRIBUTION?.trim();
  if (!url && !attribution) return { url: DEFAULT_TILE_URL, attribution: DEFAULT_TILE_ATTRIBUTION };
  if (!url || !attribution || !isAllowedTileUrl(url) || !isAllowedAttribution(attribution)) {
    console.warn(
      "Ignoring invalid VITE_TILE_URL / VITE_TILE_ATTRIBUTION; using the default tiles.",
    );
    return { url: DEFAULT_TILE_URL, attribution: DEFAULT_TILE_ATTRIBUTION };
  }
  return { url, attribution };
}

function isAllowedTileUrl(url: string): boolean {
  if (!url.startsWith("https://")) return false;
  if (!["{z}", "{x}", "{y}"].every((p) => url.includes(p))) return false;
  const placeholders = url.match(/\{[^}]*\}/g) ?? [];
  if (!placeholders.every((p) => ["{s}", "{r}", "{z}", "{x}", "{y}"].includes(p))) return false;
  try {
    return new URL(url.replace(/\{[^}]*\}/g, "0")).protocol === "https:";
  } catch {
    return false;
  }
}

function isAllowedAttribution(attribution: string): boolean {
  if (!/OpenStreetMap/.test(attribution)) return false;
  const withoutLinks = attribution
    .replace(/<a href="https:\/\/[^"<>\s]+">[^<>]*<\/a>/g, "")
    .replace(/&copy;/g, "");
  return !/[<>]/.test(withoutLinks) && !/javascript:/i.test(attribution);
}

const resolved = resolveTileConfig(
  import.meta.env as { VITE_TILE_URL?: string; VITE_TILE_ATTRIBUTION?: string },
);
export const TILE_URL = resolved.url;
export const TILE_ATTRIBUTION = resolved.attribution;

// ---------------------------------------------------------------------------
// Selectable basemaps (M07-MAP; ADR-004 amendment 2026-11-29, MAP-2 to MAP-5)
// ---------------------------------------------------------------------------

/**
 * USGS The National Map tile services: public domain ("There are no
 * restrictions"; attribution requested), no key or account, and
 * `Access-Control-Allow-Origin: *` (observed). Note the `{y}/{x}` order.
 * Tiles exist to zoom 16 in Tennessee; Leaflet upscales them beyond that.
 */
const USGS_TILE_ROOT = "https://basemap.nationalmap.gov/arcgis/rest/services";
export const USGS_TOPO_URL = `${USGS_TILE_ROOT}/USGSTopo/MapServer/tile/{z}/{y}/{x}`;
export const USGS_IMAGERY_URL = `${USGS_TILE_ROOT}/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}`;
export const USGS_MAX_NATIVE_ZOOM = 16;
const USGS_LINK = "https://www.usgs.gov/programs/national-geospatial-program/national-map";
export const USGS_TOPO_ATTRIBUTION = `Map: <a href="${USGS_LINK}">U.S. Geological Survey, The National Map</a>`;
export const USGS_IMAGERY_ATTRIBUTION = `Aerial imagery: <a href="${USGS_LINK}">U.S. Geological Survey, The National Map</a> (USDA NAIP)`;
/** Plain-text USGS credit for places that cannot render links (the stored overview image). */
export const USGS_TOPO_CREDIT = "Map: U.S. Geological Survey, The National Map";

export type BasemapId = "street" | "imagery" | "topo";

export interface Basemap {
  id: BasemapId;
  /** The selector's visible label. */
  label: string;
  url: string;
  attribution: string;
  /** The provider's highest zoom with real tiles; absent means Leaflet's default. */
  maxNativeZoom?: number;
}

/** Street keeps the build-time configuration above (Z9). */
export const BASEMAPS: Readonly<Record<BasemapId, Basemap>> = {
  street: { id: "street", label: "Street", url: TILE_URL, attribution: TILE_ATTRIBUTION },
  imagery: {
    id: "imagery",
    label: "Satellite / Aerial",
    url: USGS_IMAGERY_URL,
    attribution: USGS_IMAGERY_ATTRIBUTION,
    maxNativeZoom: USGS_MAX_NATIVE_ZOOM,
  },
  topo: {
    id: "topo",
    label: "Topographic",
    url: USGS_TOPO_URL,
    attribution: USGS_TOPO_ATTRIBUTION,
    maxNativeZoom: USGS_MAX_NATIVE_ZOOM,
  },
};

export const BASEMAP_ORDER: readonly BasemapId[] = ["street", "imagery", "topo"];

/**
 * The discovery map's basemap when the URL names none (developer refinement
 * 2026-11-29, after the hosted M07-MAP review): Topographic. It is never
 * written to the URL; Street and Satellite / Aerial are written explicitly.
 */
export const DEFAULT_BASEMAP: BasemapId = "topo";

/** The URL `basemap` parameter: `street`, `imagery`, or `topo`; anything else (or absent) is the default. */
export function parseBasemap(raw: string | null): BasemapId {
  return raw === "street" || raw === "imagery" || raw === "topo" ? raw : DEFAULT_BASEMAP;
}
