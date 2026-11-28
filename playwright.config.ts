import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";
import { getVerifiedTestDatabaseUrl } from "./backend/tests/setup/test-db-guard.js";

// One fixture run tag per Playwright run (M03-T06 Increment 6B, decision R3).
// Set here, in the runner process, before workers start; workers inherit the
// environment and `||=` keeps the inherited value when they load this config
// again. Used only to name synthetic E2E fixtures (e2e/helpers/favoritesFixtures.ts).
process.env.E2E_FIXTURE_RUN ||= randomBytes(3).toString("hex");

// Reuses the same guard used by the integration test suite — one single
// source of truth for what counts as a safe test database connection.
// Explicitly rejects any DATABASE_URL_TEST that isn't the approved local/CI
// landmarks_test, with no fallback to a development value.
const testDatabaseUrl = getVerifiedTestDatabaseUrl();

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  use: {
    baseURL: "http://localhost:3000",
  },
  // Chromium only for now (approved scope) — Firefox/WebKit and real
  // mobile/Safari checks are deferred until there's an actual product
  // journey worth cross-browser testing, per the testing-and-verification
  // skill's instruction to record limitations rather than imply coverage
  // that doesn't exist. This is a recorded limitation, not an oversight.
  //
  // M06-T02 Increment 2 (Specification 7 §5, Specification 6 v1.1 §12.12):
  // two projects against the same production build and server.
  // - "chromium": the regression project — every original spec, with service
  //   workers BLOCKED so their request interception (page.route) keeps
  //   working; e2e/sw/** is excluded.
  // - "chromium-sw": service workers ALLOWED — the dedicated e2e/sw/** specs
  //   plus two representative existing specs (smoke, auth-navigation), the
  //   only intentional duplicates.
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium", serviceWorkers: "block" },
      testIgnore: ["sw/**"],
    },
    {
      name: "chromium-sw",
      use: { browserName: "chromium", serviceWorkers: "allow" },
      testMatch: ["sw/**/*.spec.ts", "smoke.spec.ts", "auth-navigation.spec.ts"],
    },
  ],
  webServer: {
    // Assumes `npm run build` has already run (both local and CI pipelines
    // run build before e2e as a separate, explicit step). Invokes node
    // directly on the built entry point rather than `npm run start` — npm's
    // own process wrapper does not reliably forward termination signals to
    // its child on Windows, which otherwise leaves an orphaned server
    // process listening after the test run ends (confirmed during local
    // verification).
    command: "node backend/dist/server.js",
    // M07-T04 P1 (decision P-D2, 2026-11-28): never reuse a server Playwright
    // did not start. A locally running development server (for example one
    // reading landmarks_dev) was once silently reused. With `port` (not `url`)
    // Playwright detects a busy port by a TCP connection attempt only — it
    // sends no HTTP request to whatever is listening — and then fails before
    // any test runs. Readiness of its own server is likewise "port accepting
    // connections"; the database is still reached only through the explicit
    // `landmarks_test` environment below.
    port: 3000,
    timeout: 30_000,
    reuseExistingServer: false,
    // Explicit env for the spawned process — never inherits whatever
    // DATABASE_URL happens to be set in the parent shell (e.g. a
    // development value from a sourced .env). Playwright tears this
    // process down automatically when the run completes.
    env: {
      DATABASE_URL: testDatabaseUrl,
      PORT: "3000",
      NODE_ENV: "production",
      // Better Auth (M03-T02) requires a secret in every environment. This is
      // a test-only value for the spawned server, not a secret.
      BETTER_AUTH_SECRET: "test-only-better-auth-secret-not-for-production-0123456789abcdef",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_TELEMETRY: "0",
      // Production mode requires an explicit choice; no mail leaves the e2e server.
      MAIL_TRANSPORT: "disabled",
      // M03-T03 decision 6: auth journeys register and sign in repeatedly from
      // one address, which the production limiter (e.g. 5 registrations per
      // 10 minutes) would throttle. Limiting itself is verified by the
      // backend's own rate-limit integration tests, not here.
      AUTH_RATE_LIMIT_ENABLED: "false",
      // M05-T06 decision D11 — TEST-ONLY: this production-mode E2E server enables
      // trip sharing so the sharing journeys can run against the real API. It
      // does NOT change the production default (off when NODE_ENV=production,
      // backend/src/config/trip-sharing.ts) and is not approval to share in
      // production (release blockers under M07-T05). Sharing-disabled behavior
      // is covered by backend integration, frontend unit, and intercepted
      // browser tests; there is no second server.
      TRIP_SHARING_ENABLED: "true",
      // M07-T05 Increment 1b — TEST-ONLY: registration is OFF by default when
      // NODE_ENV=production (backend/src/config/registration.ts). The journeys
      // register synthetic accounts, so this server opts in explicitly. Not an
      // approval to open production registration. The closed state is covered
      // by backend integration tests (direct API) and frontend tests, plus an
      // intercepted browser test (e2e/registration-closed.spec.ts).
      REGISTRATION_ENABLED: "true",
    },
  },
});
