import { NavLink, Outlet } from "react-router";
import { useAccountSecurity } from "../auth/accountSecurity";
import { useAuth } from "../auth/session";
import { BrandEmblem } from "../components/BrandEmblem";
import { Icon, type IconName } from "../components/Icon";
import { RidgeSilhouette } from "../components/RidgeSilhouette";
import { ConnectivityBanner } from "../connectivity/ConnectivityBanner";
import { UpdateNotice } from "../pwa/UpdateNotice";
import { AccountNav } from "./AccountNav";
import styles from "./AppLayout.module.css";

function PrimaryLink({
  to,
  icon,
  end,
  children,
}: {
  to: string;
  icon: IconName;
  end?: boolean;
  children: string;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => (isActive ? styles.navLinkActive : styles.navLink)}
    >
      <Icon name={icon} size={20} className={styles.navIcon} />
      {children}
    </NavLink>
  );
}

/**
 * The persistent application shell (M02-T01; Hidden Tennessee branding
 * M07-T03 Increment 1): semantic header/nav/main/footer landmarks, a
 * skip-to-content link, and the route outlet.
 *
 * Unchanged behaviour: the account area (`AccountNav`) needs `AuthProvider`
 * above it; Favorites and Trips appear for a VERIFIED signed-in user only
 * (K6) — never while the session is loading, unavailable, or anonymous;
 * Trips is current on `/trips` only (`end`), not on a trip page; the offline
 * library appears when this device may show saved copies (M06-T03 3e); the
 * notices sit between the header and `<main>`. The application offers no
 * installation control of its own (M07-T03 Increment 4): installation is left
 * entirely to the browser, which the manifest and service worker still enable.
 */
export function AppLayout() {
  const { session } = useAuth();
  const { offline } = useAccountSecurity();
  return (
    <div className={styles.appShell}>
      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.brand}>
          <BrandEmblem size={52} />
          <div className={styles.wordmark}>
            <h1 className={styles.title}>Hidden Tennessee</h1>
            <p className={styles.tagline}>A natural landmarks explorer</p>
          </div>
        </div>
        <nav aria-label="Primary" className={styles.nav}>
          <PrimaryLink to="/" end icon="discover">
            Discover
          </PrimaryLink>
          {session.status === "authenticated" ? (
            <>
              <PrimaryLink to="/favorites" icon="favorites">
                Favorites
              </PrimaryLink>
              <PrimaryLink to="/trips" end icon="trips">
                Trips
              </PrimaryLink>
            </>
          ) : null}
          {session.status === "authenticated" || offline === "offline-read" ? (
            <PrimaryLink to="/offline" icon="offline">
              Offline library
            </PrimaryLink>
          ) : null}
        </nav>
        <AccountNav />
      </header>
      {/* M06-T02 Increment 3a: connection feedback (renders nothing visible when there is none). */}
      <ConnectivityBanner />
      {/* M06-T02 Increment 4a: application-update notices (informational; nothing visible when there is none). */}
      <UpdateNotice />
      <main id="main-content" tabIndex={-1} className={`${styles.main} ht-topo`}>
        <Outlet />
      </main>
      <footer className={styles.footer}>
        <div className={styles.ridge}>
          <RidgeSilhouette />
        </div>
        <div className={styles.footerInner}>
          <p>
            <span className={styles.footerBrand}>Hidden Tennessee</span> — landmark locations
            courtesy of Tennessee Landforms, compiled by Tom Dunigan.
          </p>
        </div>
      </footer>
    </div>
  );
}
