import { divIcon } from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "../map/leaflet-overrides.css";
import { CategoryIcon } from "../components/CategoryIcon";
import { glyphSvgMarkup } from "../components/categoryGlyphs";
import { categoryColor } from "../map/categoryMarkerStyle";
import { TILE_URL } from "../map/tile-config";
import styles from "./FavoriteMapPreview.module.css";

/**
 * A small, non-interactive location preview for one AVAILABLE favorite
 * (M07-T03 Increment 2; developer decision D3, docs/design/favorites.png).
 *
 * - Only ever given the validated coordinates of an `available` entry — the
 *   favorites page renders the category-icon fallback for redacted and
 *   unavailable entries, which carry no coordinates at all (api/favorites.ts).
 * - Decorative and inert: `aria-hidden`, every Leaflet interaction and the
 *   keyboard handler disabled (so the container is not focusable), no zoom or
 *   attribution controls (no links inside). The page carries one linked map
 *   attribution; each preview shows a plain-text credit.
 * - Bounded tile requests: a fixed small size at one fixed zoom, so each
 *   preview needs only the few tiles under it, and the map mounts only once
 *   its card comes near the viewport (IntersectionObserver). Without
 *   IntersectionObserver, or until visible, the category-icon tile is shown.
 */

export const PREVIEW_ZOOM = 12;
/** Start loading slightly before a card scrolls into view. */
const PRELOAD_MARGIN = "200px";

export interface FavoriteMapPreviewProps {
  latitude: number;
  longitude: number;
  category: string;
}

export function FavoriteMapPreview({ latitude, longitude, category }: FavoriteMapPreviewProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = frameRef.current;
    if (visible || node === null || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  const icon = useMemo(
    () =>
      divIcon({
        className: styles.markerHost,
        html: `<span class="${styles.marker}" style="background-color:${categoryColor(category)}">${glyphSvgMarkup(category, 2.2)}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    [category],
  );

  return (
    <div
      ref={frameRef}
      className={styles.frame}
      aria-hidden="true"
      data-testid="favorite-map-preview"
      data-state={visible ? "map" : "fallback"}
    >
      {visible ? (
        <>
          <MapContainer
            center={[latitude, longitude]}
            zoom={PREVIEW_ZOOM}
            className={styles.map}
            zoomControl={false}
            attributionControl={false}
            dragging={false}
            touchZoom={false}
            doubleClickZoom={false}
            scrollWheelZoom={false}
            boxZoom={false}
            keyboard={false}
          >
            <TileLayer url={TILE_URL} keepBuffer={0} />
            <Marker
              position={[latitude, longitude]}
              icon={icon}
              interactive={false}
              keyboard={false}
            />
          </MapContainer>
          <span className={styles.credit}>© OpenStreetMap</span>
        </>
      ) : (
        <span className={styles.fallback}>
          <CategoryIcon category={category} size="md" />
        </span>
      )}
    </div>
  );
}

/** A preview-sized category tile, for entries that have no location to show. */
export function FavoritePreviewFallback({ category }: { category?: string }) {
  return (
    <div
      className={styles.frame}
      aria-hidden="true"
      data-testid="favorite-map-preview"
      data-state="fallback"
    >
      <span className={styles.fallback}>
        <CategoryIcon category={category ?? "other"} size="md" />
      </span>
    </div>
  );
}
