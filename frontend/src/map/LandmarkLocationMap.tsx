import { CircleMarker, MapContainer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./leaflet-overrides.css";
import { BasemapSelector } from "./BasemapSelector";
import { BasemapTileLayer } from "./BasemapTileLayer";
import { categoryColor } from "./categoryMarkerStyle";
import { DEFAULT_BASEMAP, type BasemapId } from "./tile-config";
import styles from "./LandmarkLocationMap.module.css";

export interface LandmarkLocationMapProps {
  latitude: number;
  longitude: number;
  category: string;
  displayName: string;
  /** The selected basemap; Topographic (`DEFAULT_BASEMAP`) when omitted. */
  basemap?: BasemapId;
  /** When provided, the shared "Map style" selector is shown over the map. */
  onBasemapChange?: (basemap: BasemapId) => void;
}

const SINGLE_POINT_ZOOM = 13;

/**
 * A minimal single-point map for one landmark's profile (M02-T04) — distinct
 * from the Tennessee-wide discovery map (`LandmarkMap`, M02-T02). The caller
 * (`LandmarkProfilePage`) mounts this only for a validated full `PUBLIC`
 * profile with valid coordinates; it never fetches data itself, shows no
 * other markers, and has no nearby-landmark discovery or routing.
 *
 * Map-consistency refinement (2026-11-29): like the discovery map, it uses
 * the shared basemap layer (Topographic by default) and selector, and zooms
 * with the mouse wheel toward the cursor while the pointer is over it.
 */
export function LandmarkLocationMap({
  latitude,
  longitude,
  category,
  displayName,
  basemap = DEFAULT_BASEMAP,
  onBasemapChange,
}: LandmarkLocationMapProps) {
  return (
    <div
      className={styles.mapWrapper}
      role="region"
      aria-label={`Map showing the location of ${displayName}`}
    >
      {onBasemapChange ? <BasemapSelector value={basemap} onChange={onBasemapChange} /> : null}
      <MapContainer
        center={[latitude, longitude]}
        zoom={SINGLE_POINT_ZOOM}
        scrollWheelZoom={true}
        className={styles.mapContainer}
      >
        <BasemapTileLayer basemap={basemap} />
        <CircleMarker
          center={[latitude, longitude]}
          radius={8}
          pathOptions={{
            color: "#1f2937",
            weight: 1,
            fillColor: categoryColor(category),
            fillOpacity: 0.85,
          }}
        />
      </MapContainer>
    </div>
  );
}
