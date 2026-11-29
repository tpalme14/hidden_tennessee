import { useEffect, useState } from "react";
import { BASEMAP_ORDER, BASEMAPS, type BasemapId } from "./tile-config";
import styles from "./BasemapSelector.module.css";

/**
 * The discovery map's "Map style" selector (M07-MAP; Specification 2 §3.2
 * clarification, MAP-3 to MAP-5). Native radio buttons in a fieldset: one Tab
 * stop, arrow keys choose, and the legend names the group for screen readers.
 * It sits OUTSIDE the Leaflet container, so its clicks and keys never pan or
 * zoom the map, and changing it never moves the map or starts a search.
 */
export function BasemapSelector({
  value,
  onChange,
}: {
  value: BasemapId;
  onChange: (basemap: BasemapId) => void;
}) {
  // The URL update that carries `value` is asynchronous (a router navigation),
  // so the choice is shown at once and then follows the URL (Back, reload).
  const [selected, setSelected] = useState(value);
  useEffect(() => setSelected(value), [value]);
  return (
    <fieldset className={styles.selector}>
      <legend className={styles.legend}>Map style</legend>
      <div className={styles.options}>
        {BASEMAP_ORDER.map((id) => (
          <label key={id} className={styles.option}>
            <input
              type="radio"
              name="discovery-basemap"
              value={id}
              checked={selected === id}
              onChange={() => {
                setSelected(id);
                onChange(id);
              }}
              className={styles.input}
            />
            <span>{BASEMAPS[id].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
