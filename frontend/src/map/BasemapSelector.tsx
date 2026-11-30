import { useEffect, useId, useState } from "react";
import { BASEMAP_ORDER, BASEMAPS, type BasemapId } from "./tile-config";
import styles from "./BasemapSelector.module.css";

/**
 * The "Map style" selector of the primary maps — Discover, landmark profile,
 * and private and shared trips (M07-MAP; Specification 2 §3.2 clarification,
 * MAP-3 to MAP-5; map-consistency refinement 2026-11-29). It overlays the
 * bottom-right corner of its nearest positioned ancestor, which must contain
 * only the map. Native radio buttons in a fieldset: one Tab
 * stop, arrow keys choose, and the legend names the group for screen readers.
 * It sits OUTSIDE the Leaflet container, so its clicks and keys never pan or
 * zoom the map, and changing it never moves the map or starts a search.
 */
export function BasemapSelector({
  value,
  onChange,
  hidden = false,
}: {
  value: BasemapId;
  onChange: (basemap: BasemapId) => void;
  /** True while a map popup is open (`PopupOpenReporter`): hidden, and out of the tab order. */
  hidden?: boolean;
}) {
  // The URL update that carries `value` is asynchronous (a router navigation),
  // so the choice is shown at once and then follows the URL (Back, reload).
  const [selected, setSelected] = useState(value);
  useEffect(() => setSelected(value), [value]);
  const groupName = `basemap-${useId()}`;
  return (
    <fieldset className={hidden ? `${styles.selector} ${styles.hidden}` : styles.selector}>
      <legend className={styles.legend}>Map style</legend>
      <div className={styles.options}>
        {BASEMAP_ORDER.map((id) => (
          <label key={id} className={styles.option}>
            <input
              type="radio"
              name={groupName}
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
