import { useLocation, useNavigate, useParams } from "react-router";
import { parseSafeHttpUrl } from "../api/landmarkProfileValidation";
import { CategoryIcon } from "../components/CategoryIcon";
import { ErrorState } from "../components/ErrorState";
import { Icon } from "../components/Icon";
import { LandmarkSourceNotice } from "../components/LandmarkSourceNotice";
import { COORDINATE_DISCLAIMER } from "../offline/offlineText";
import styles from "./LandmarkProfilePage.module.css";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { LoadingState } from "../components/LoadingState";
import { categoryLabel } from "../map/categoryMarkerStyle";
import { useBasemapUrlParam } from "../map/basemapUrl";
import { LandmarkLocationMap } from "../map/LandmarkLocationMap";
import { OfflineCopyControl, SavedCopyLink } from "../offline/OfflineCopyControl";
import { ReviewsSection } from "../reviews/ReviewsSection";
import { AddToTripButton } from "../trips/AddToTripButton";
import { useLandmarkProfile } from "./useLandmarkProfile";

/**
 * Landmark profile route (M02-T04). Renders exactly one of: the full public
 * profile, the strict §9.4a minimal redacted profile (identical regardless
 * of whether the record is UNREVIEWED or SENSITIVE — that distinction is
 * never exposed), or the generic unavailable page — never a partial or
 * best-effort render of anything else.
 */
export function LandmarkProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [status, retry] = useLandmarkProfile(id);
  const navigate = useNavigate();
  const location = useLocation();
  const cameFromDiscovery = Boolean(
    (location.state as { fromDiscovery?: boolean } | null)?.fromDiscovery,
  );

  function handleReturn() {
    // `navigate(-1)` only when we can reliably establish this page was
    // reached via our own in-app discovery links (marked at link-creation
    // time with `state.fromDiscovery` — see LandmarkMarkersRenderer/
    // LandmarkSearch), which also restores the discovery route's exact
    // query-string state (spec §9.6) with no extra encoding needed. A direct
    // or externally linked profile visit has no such state to return to, so
    // it falls back to the plain discovery route instead of an unrelated or
    // out-of-app history entry (M02-T07, closing the M02-T04 follow-up).
    if (cameFromDiscovery) {
      navigate(-1);
    } else {
      navigate("/");
    }
  }

  return (
    <section aria-labelledby="profile-heading" className={styles.page}>
      {/* M07-T03 Increment 2: the return action leads the page, as in
          docs/design/landmark-profile.png (offered in every state, as before). */}
      <p className={styles.back}>
        <button type="button" onClick={handleReturn} className="ht-button-quiet">
          <Icon name="arrowLeft" size={20} />
          Back to Discover
        </button>
      </p>

      {status.kind === "loading" ? (
        <>
          <h2 id="profile-heading">Landmark Profile</h2>
          <LoadingState label="Loading landmark…" />
        </>
      ) : null}

      {status.kind === "error" ? (
        <>
          <h2 id="profile-heading">Landmark Profile</h2>
          <ErrorState message={status.message} onRetry={retry} />
          {/* OFF-UX-2: a link to a saved copy, never a silent replacement. */}
          {id !== undefined ? <SavedCopyLink kind="landmark" id={id} /> : null}
        </>
      ) : null}

      {status.kind === "unavailable" ? (
        <>
          <h2 id="profile-heading">Landmark unavailable</h2>
          <p>This landmark is no longer available in the explorer.</p>
        </>
      ) : null}

      {status.kind === "minimal" ? (
        <>
          <ProfileHeader
            displayName={status.profile.display_name}
            category={status.profile.category}
          />
          <p className="ht-notice">Full details for this landmark are not currently available.</p>
        </>
      ) : null}

      {status.kind === "full" ? (
        <FullProfileContent
          id={status.profile.id}
          displayName={status.profile.display_name}
          category={status.profile.category}
          latitude={status.profile.latitude}
          longitude={status.profile.longitude}
          sourceDescription={status.profile.source_description}
          sourceAccessLabel={status.profile.source_access_label}
          sourceUrl={status.profile.source_url}
        />
      ) : null}
    </section>
  );
}

interface FullProfileContentProps {
  id: string;
  displayName: string;
  category: string;
  latitude: number;
  longitude: number;
  sourceDescription: string | null;
  sourceAccessLabel: string | null;
  sourceUrl: string | null;
}

function FullProfileContent({
  id,
  displayName,
  category,
  latitude,
  longitude,
  sourceDescription,
  sourceAccessLabel,
  sourceUrl,
}: FullProfileContentProps) {
  const safeUrl = parseSafeHttpUrl(sourceUrl);
  // The map style lives in this page's query; the write keeps `fromDiscovery`.
  const [basemap, selectBasemap] = useBasemapUrlParam();

  // M07-T03 Increment 2 — field-guide layout (docs/design/landmark-profile.png):
  // header, actions, then guidance and source details beside the map and
  // coordinates; reviews follow a divider. Every field and notice is unchanged.
  return (
    <>
      <ProfileHeader displayName={displayName} category={category} />
      <div className={styles.actions}>
        {/* Full profiles are active PUBLIC landmarks only — the one profile kind
            that can be favorited (M03-T06; D1). Never rendered for the minimal
            (redacted), unavailable, loading, or error states. */}
        <FavoriteButton landmarkId={id} displayName={displayName} />
        {/* Add to trip (M05-T04 Increment 5): like Favorite, offered only on the
            full profile of an active PUBLIC landmark. Keyed by landmark so no
            picker state carries over to another landmark. */}
        <AddToTripButton key={id} landmarkId={id} displayName={displayName} />
        {/* Save for offline (M06-T03 3e): full profiles only; separate from Favorite. */}
        <OfflineCopyControl key={`offline-${id}`} kind="landmark" id={id} name={displayName} />
      </div>

      <div className={styles.columns}>
        <div className={styles.guide}>
          <LandmarkSourceNotice
            displayName={displayName}
            accessLabel={sourceAccessLabel}
            disclaimer={COORDINATE_DISCLAIMER}
          />
          {sourceDescription || sourceAccessLabel || safeUrl ? (
            <dl className={styles.details}>
              {sourceDescription ? (
                <div>
                  <dt>Source description</dt>
                  <dd>{sourceDescription}</dd>
                </div>
              ) : null}
              {sourceAccessLabel ? (
                <div>
                  <dt>Source access label</dt>
                  <dd>{sourceAccessLabel}</dd>
                </div>
              ) : null}
              {safeUrl ? (
                <div>
                  <dt>Source page</dt>
                  <dd>
                    <a href={safeUrl} target="_blank" rel="noreferrer noopener">
                      {safeUrl}
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </div>

        <div className={styles.location}>
          <div className={styles.mapCard}>
            <LandmarkLocationMap
              latitude={latitude}
              longitude={longitude}
              category={category}
              displayName={displayName}
              basemap={basemap}
              onBasemapChange={selectBasemap}
            />
          </div>
          <div className={styles.coordinates}>
            <Icon name="pin" size={24} className={styles.coordinatesIcon} />
            <span className={styles.coordinatesLabel}>Coordinates</span>
            <span className={styles.coordinatesValue}>
              Latitude {latitude}, longitude {longitude}
            </span>
          </div>
        </div>
      </div>

      <RidgeDivider />
      {/* Reviews (M04-T03): full profiles only — the minimal (redacted),
          unavailable, loading, and error states never mount this, so they
          never request reviews. Keyed by landmark so nothing carries over. */}
      <ReviewsSection key={id} landmarkId={id} />
    </>
  );
}

function ProfileHeader({ displayName, category }: { displayName: string; category: string }) {
  return (
    <div className={styles.header}>
      <CategoryIcon category={category} size="lg" />
      <div className={styles.headerText}>
        <h2 id="profile-heading">{displayName}</h2>
        <p className={styles.category}>{categoryLabel(category)}</p>
      </div>
    </div>
  );
}

/** Decorative divider with a small ridge mark (aria-hidden). */
function RidgeDivider() {
  return (
    <div className={styles.divider} aria-hidden="true">
      <svg viewBox="0 0 48 20" width="48" height="20" fill="none" stroke="currentColor">
        <path d="M2 18 16 5l7 7 6-5 17 11" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M11 18 19 11" strokeWidth="1.2" />
      </svg>
    </div>
  );
}
