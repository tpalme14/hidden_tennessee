/**
 * `Cache-Control` for files served from the frontend build (M07-T05, developer
 * decision Z8; Increment 1b). The single definition used by the application
 * (`app.ts`, `express.static`) AND by the test-only update server
 * (`e2e/support/update-server.ts`), so the service-worker update tests run
 * under the production policy rather than a copy of it. Dependency-free so
 * the e2e harness can import it without loading the application environment.
 *
 * - Content-hashed build assets (`assets/<name>-<8-character hash>.<ext>`) are
 *   cached for a year and marked immutable: a changed file always gets a new
 *   name. The 8-character hash is Vite's default naming.
 * - Every other build file — `index.html`, `sw.js`, the manifest, icons,
 *   unhashed files — gets `public, max-age=0`, the default `express.static`
 *   (serve-static/send) would otherwise send, so browsers revalidate them.
 *
 * Routes that set their own policy (the API's `private, no-store`, the
 * shared-trip page's `no-store`) are not static files and are unaffected.
 */

/** Matched against the served file's path relative to the build directory, with "/" separators. */
export const HASHED_ASSET_FILE =
  /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|css|woff2|woff|png|svg|jpg|webp)$/;
export const HASHED_ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** serve-static's own default (`maxAge: 0`), stated explicitly. */
export const DEFAULT_STATIC_CACHE_CONTROL = "public, max-age=0";

export function staticCacheControl(relativePath: string): string {
  return HASHED_ASSET_FILE.test(relativePath)
    ? HASHED_ASSET_CACHE_CONTROL
    : DEFAULT_STATIC_CACHE_CONTROL;
}
