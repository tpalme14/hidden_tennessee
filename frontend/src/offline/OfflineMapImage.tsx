import { useEffect, useState } from "react";
import { USGS_TOPO_CREDIT } from "../map/tile-config";
import type { LandmarkEntry, TripEntry } from "./snapshots";
import { useSnapshotView } from "./useSnapshotView";
import styles from "./OfflineMapImage.module.css";

type ImageState = { kind: "loading" } | { kind: "none" } | { kind: "shown"; url: string };

/**
 * A saved copy's static topographic overview image (M07-MAP; Specification 6
 * §7.5, AC-42/43). Non-interactive: a plain image with a text alternative and
 * the visible USGS attribution — never a map, and never described as a
 * download. It is read through the gated `getMapImage`, which returns an image
 * only for the CURRENT available record, and is re-read whenever the view
 * publishes that entry again (a refresh, or a late image being attached).
 */
export function OfflineMapImage({
  kind,
  id,
  entry,
  alt,
}: {
  kind: "landmark" | "trip";
  id: string;
  /** The published entry; a new object means "read again". */
  entry: LandmarkEntry | TripEntry;
  alt: string;
}) {
  const { ops } = useSnapshotView();
  const [state, setState] = useState<ImageState>({ kind: "loading" });

  useEffect(() => {
    let current = true;
    let url: string | null = null;
    void ops.getMapImage(kind, id).then((image) => {
      if (!current) return;
      if (image === null || typeof URL.createObjectURL !== "function") {
        setState({ kind: "none" });
        return;
      }
      url = URL.createObjectURL(new Blob([image.bytes], { type: image.mediaType }));
      setState({ kind: "shown", url });
    });
    return () => {
      current = false;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [ops, kind, id, entry]);

  if (state.kind === "loading") return null;
  if (state.kind === "none") {
    return <p className={styles.none}>No topographic overview image is stored with this copy.</p>;
  }
  return (
    <figure className={styles.figure}>
      <img src={state.url} alt={alt} width={640} height={400} className={styles.image} />
      <figcaption className={styles.caption}>{USGS_TOPO_CREDIT}</figcaption>
    </figure>
  );
}
