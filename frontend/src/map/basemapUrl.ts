import { useCallback } from "react";
import { useLocation, useSearchParams } from "react-router";
import { DEFAULT_BASEMAP, parseBasemap, type BasemapId } from "./tile-config";

/**
 * The `basemap` URL parameter, shared by the four primary maps (M07-MAP;
 * map-consistency refinement 2026-11-29): `street` or `imagery` is written
 * explicitly; the Topographic default is never written (and is removed).
 * Every other parameter is kept.
 */
export function withBasemapParam(prev: URLSearchParams, basemap: BasemapId): URLSearchParams {
  const next = new URLSearchParams(prev);
  if (basemap === DEFAULT_BASEMAP) next.delete("basemap");
  else next.set("basemap", basemap);
  return next;
}

/**
 * The selected basemap of a profile or trip page, kept in that page's own URL
 * (`?basemap=`), for maps outside Discover (which keeps its own URL state).
 * The write replaces the current history entry (no extra Back step), keeps the
 * path (so a share token stays where it is), the other parameters, and the
 * history entry's state (so, for example, a profile's "Back to Discover"
 * still knows it came from Discover), and never resets the scroll. (A URL
 * hash is not kept; none of these pages uses one.)
 */
export function useBasemapUrlParam(): [BasemapId, (basemap: BasemapId) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const state: unknown = location.state;
  const basemap = parseBasemap(searchParams.get("basemap"));
  const select = useCallback(
    (next: BasemapId) => {
      setSearchParams((prev) => withBasemapParam(prev, next), {
        replace: true,
        preventScrollReset: true,
        state,
      });
    },
    [setSearchParams, state],
  );
  return [basemap, select];
}
