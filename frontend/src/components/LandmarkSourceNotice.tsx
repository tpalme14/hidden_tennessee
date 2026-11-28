import { Icon } from "./Icon";
import styles from "./LandmarkSourceNotice.module.css";

/**
 * Source attribution and visitor guidance for a coordinate-bearing landmark
 * view (trusted-source classification, ADR-015; 2026-11-27). Rendered on the
 * full profile of a PUBLIC landmark and on a saved offline copy — never on
 * the minimal (redacted) or unavailable profiles.
 *
 * Landmark-specific notices use only fields the source already provides and
 * the application already stores (no new fields):
 * - the source's access label `private` (`source_access_label`);
 * - a `?` in the source's own name for the waypoint (`display_name`), which
 *   the source uses to mark an uncertain location.
 *
 * Every imported landmark currently comes from the single approved source,
 * Tennessee Landforms. If another source is approved, the attribution must
 * become per-source (ADR-015).
 *
 * M07-T03 Increment 2 (docs/design/landmark-profile.png): the landmark-specific
 * notices are caution callouts and the guidance is a bulleted "Visitor
 * guidance" box. The wording is unchanged; a page may pass its own coordinate
 * disclaimer to lead the guidance list.
 */

export const SOURCE_NAME = "Tennessee Landforms";
export const SOURCE_URL = "https://tnlandforms.us/landforms/";
export const SOURCE_COMPILER = "Tom Dunigan";

/** The visitor guidance, one point per list item. */
export const VISITOR_GUIDANCE_POINTS = [
  "Coordinates may be approximate.",
  "Some locations are off-trail and difficult or unsafe to reach.",
  "Many are on private land: get the landowner's permission before entering private property.",
] as const;
export const VISITOR_GUIDANCE = VISITOR_GUIDANCE_POINTS.join(" ");
export const PRIVATE_PROPERTY_NOTICE =
  "The source lists this location as private property. Do not enter without the landowner's permission.";
export const UNCERTAIN_LOCATION_NOTICE =
  "The source marks this location as uncertain, so its coordinates may be approximate or unverified.";

export function isPrivatePropertyLabel(label: string | null | undefined): boolean {
  return typeof label === "string" && label.trim().toLowerCase() === "private";
}

export function isUncertainLocationName(name: string): boolean {
  return name.includes("?");
}

export function LandmarkSourceNotice({
  displayName,
  accessLabel,
  disclaimer,
}: {
  displayName: string;
  accessLabel: string | null | undefined;
  /** Optional page statement shown as the first guidance point. */
  disclaimer?: string;
}) {
  return (
    <section aria-label="Location source and access" className={styles.notice}>
      {isPrivatePropertyLabel(accessLabel) ? (
        <div className={`ht-notice ht-notice-caution ${styles.callout}`}>
          <Icon name="lock" size={24} className={styles.calloutIcon} />
          <div>
            <p className={styles.title}>Private property</p>
            <p>{PRIVATE_PROPERTY_NOTICE}</p>
          </div>
        </div>
      ) : null}
      {isUncertainLocationName(displayName) ? (
        <div className={`ht-notice ht-notice-caution ${styles.callout}`}>
          <Icon name="alert" size={24} className={styles.calloutIcon} />
          <div>
            <p className={styles.title}>Uncertain location</p>
            <p>{UNCERTAIN_LOCATION_NOTICE}</p>
          </div>
        </div>
      ) : null}
      <div className={`ht-notice ${styles.callout}`}>
        <Icon name="info" size={24} className={styles.guidanceIcon} />
        <div>
          <p className={styles.title}>Visitor guidance</p>
          <ul className={styles.points}>
            {disclaimer ? <li>{disclaimer}</li> : null}
            {VISITOR_GUIDANCE_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      </div>
      <p className={styles.attribution}>
        <Icon name="book" size={22} className={styles.attributionIcon} />
        <span>
          Location data:{" "}
          <a href={SOURCE_URL} target="_blank" rel="noreferrer noopener">
            {SOURCE_NAME}
          </a>
          , compiled by {SOURCE_COMPILER}.
        </span>
      </p>
    </section>
  );
}
