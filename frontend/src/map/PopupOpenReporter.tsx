import { useEffect } from "react";
import { useMap } from "react-leaflet";

/**
 * Reports whether a popup is open on the surrounding map (map-consistency
 * refinement 2026-11-29). The "Map style" selector sits above all of
 * Leaflet's panes, so a popup cannot be raised above it; while a popup is
 * open the selector steps aside instead, and no popup content is covered.
 * Rendered inside a `MapContainer`; renders nothing.
 */
export function PopupOpenReporter({ onChange }: { onChange: (open: boolean) => void }) {
  const map = useMap();
  useEffect(() => {
    const opened = () => onChange(true);
    const closed = () => onChange(false);
    map.on("popupopen", opened);
    map.on("popupclose", closed);
    return () => {
      map.off("popupopen", opened);
      map.off("popupclose", closed);
    };
  }, [map, onChange]);
  return null;
}
