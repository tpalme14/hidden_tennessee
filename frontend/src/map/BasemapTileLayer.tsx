import { TileLayer } from "react-leaflet";
import { BASEMAPS, type BasemapId } from "./tile-config";

/** Leaflet's TileLayer default, kept for every basemap (USGS tiles are upscaled above 16). */
export const BASEMAP_MAX_ZOOM = 18;

/**
 * The one tile layer of a primary map (M07-MAP): the selected basemap's URL,
 * attribution, and native-zoom cap. Keyed by basemap, so a switch replaces
 * only the tiles — the map (position, zoom, markers, popups) is untouched —
 * and only the selected provider is ever requested.
 */
export function BasemapTileLayer({
  basemap,
  onTileError,
}: {
  basemap: BasemapId;
  onTileError?: () => void;
}) {
  const layer = BASEMAPS[basemap];
  return (
    <TileLayer
      key={layer.id}
      url={layer.url}
      attribution={layer.attribution}
      maxZoom={BASEMAP_MAX_ZOOM}
      {...(layer.maxNativeZoom !== undefined ? { maxNativeZoom: layer.maxNativeZoom } : {})}
      {...(onTileError ? { eventHandlers: { tileerror: onTileError } } : {})}
    />
  );
}
