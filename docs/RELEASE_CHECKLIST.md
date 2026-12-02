# Release Checklist

**Status:** Initialized 2026-11-27 at M06-T05 (Milestone 06 verification) to record the FR-14
deferral. Updated 2026-11-30: the final hosted verification gate is closed (33 of 33), and HSTS is an
accepted limitation. **Not a release approval.** The checklist is completed in Milestone 07 (M07-T01–M07-T07),
and release requires the developer's explicit authorization after reviewing the evidence
(Specification 7 §9).

**Format (Specification 7 §9):** each release criterion is recorded as **Pass**, **Fail**,
**Deferred with approval**, or **Not applicable**, with evidence links and an approver. Failed
mandatory criteria cannot be waived implicitly. Items not yet assessed are listed separately as
**open**; they carry no status until assessed.

## Recorded criteria

| Criterion | Status | Evidence | Approver | Date |
|---|---|---|---|---|
| FR-14 — bounded offline map downloads (Specification 7 §9, §10.4.2) | **Deferred with approval** | M00-T06 feasibility study and deferral (`docs/IMPLEMENTATION_PLAN.md`, M00-T06); Specification 6 §7.4 and OFF-GATE-2 (§12.13); Specification 7 §10.4.2 Phase 1 deferral record; M06-T04 recorded as Deferred; interface verification that nothing offers or implies offline map downloads (Specification 6 AC-30: M06-T03 3g check (g5), `e2e/offline-final.spec.ts`) | Developer | Decision 2026-10-30; recorded here 2026-11-27 |
| Sensitive-location classification policy, including persistent offline distribution of coordinates (OFF-GATE-1) (Specification 7 §7, §9, §10.4.3; Specification 6 §12.13) | **Pass** | Trusted-source policy ADR-015 (decisions C1–C6); amendments to Specifications 1, 2, 6, and 7; approved-source configuration `backend/src/import/approved-sources.ts` with import tests (approved, unapproved, preservation); attribution and visitor guidance with tests; unchanged disclosure suites (backend redaction matrices, M07-T01 J2a/J2b) green; guarded `landmarks_dev` classification (1,692 rows, provenance-verified, rollback export outside the repository); read-only smoke check (`docs/IMPLEMENTATION_PLAN.md`, trusted-source classification records) | Developer | 2026-11-27 |
| Final hosted verification of the release commit `a403de1` (Specification 7 §6) | **Pass** | Developer-run 2026-11-30 after one Manual Deploy: **33 of 33** functional and configuration checks passed (maps 12/12; offline overview images 5/5; registration, sharing, production configuration, and log review 6/6; installed iPhone PWA with authenticated offline access, offline sign-out, and reconnection 8/8; application update and offline access afterwards 2/2). Separately, a developer-supplied production HEAD response (18:21:42 GMT) showed HTTP 200 over HTTPS, `Cache-Control: public, max-age=0`, `Content-Security-Policy: frame-ancestors 'none'`, `Referrer-Policy: strict-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Vary: Accept-Encoding`. That request does **not** reverify compression (`docs/IMPLEMENTATION_PLAN.md`, final M07-MAP record; `DEPLOYMENT.md` §10, §16) | Developer | 2026-11-30 |
| HSTS on the hosted origin (ADR-008 amendment Z6; Specification 3 §9.1 clarification) | **Deferred with approval** (accepted release limitation) | Implemented and locally tested (`backend/tests/hsts.integration.test.ts`); **absent** on the hosted origin on 2026-11-28 and 2026-11-30; cause not investigated. The developer accepted it as a documented limitation on 2026-11-30 and authorized no further infrastructure work | Developer | 2026-11-30 |
| WCAG 2.2 SC 2.5.8 target size — crowded Discover map markers (Specification 2 §8) | **Pass via the approved "Equivalent" exception**, scoped to Discover map markers only | Developer approval 2026-11-28 (M07-T03); `e2e/accessibility.spec.ts` `scanDiscovery`: axe `target-size` is accepted only for map-marker nodes, each with **functional equivalence verified** (keyboard-opened popup content and destination match the "Landmarks on the map" item; the equivalent link is ≥ 24 × 24 px; following it opens the same profile and returns to Discover); no blanket rule exclusion, and other findings still fail | Developer | 2026-11-28 |

**Target-size exception conditions:** markers keep their 24 × 24 px targets; the exception covers
spacing between crowded markers only. Verified in Chromium with synthetic markers at 320, 768, and
1280 px, not with the full dataset or other browsers. Touch users may still find crowded markers
hard to tap (the list, zoom, and name search are the alternatives). This is **not** a claim of full
WCAG conformance.

**Classification conditions carried with the Pass:**
- **Source licensing:** Tennessee Landforms invites reuse of its coordinates but states no explicit redistribution licence. Only waypoint data is reused, with attribution; no photographs or prose are copied.
- **Offline freshness:** saved coordinates may be outdated while a device is disconnected (decision C5).
- **Production:** production data must be classified by the same policy (the importer's insert rule, or the same guarded statement) under M07-T05. Adding another source needs an explicit decision.
- This Pass does **not** satisfy the trip-sharing production gate (share-token access-log review and explicit enablement approval) or any other gate.

**FR-14 conditions carried with the deferral:** the release must not present offline map downloads
as delivered; no persistent tile downloads against public OSM tile servers or another provider
without explicit permission; reconsidering FR-14 or selecting a provider needs a new, explicit
developer decision. The deferral does **not** satisfy any other gate — in particular, a production
tile provider for the **online** map is still unselected (Specification 7 §7; ADR-004).

## Open items carried forward from Milestone 06 (not yet assessed)

| Item | Source | Assigned |
|---|---|---|
| Manual assistive-technology verification (Specification 6 AC-29, AC-41; M06-T02 obligation A2; connectivity-banner announcements) — **still not performed after M07-T03** (automated axe and keyboard evidence only); needs NVDA and VoiceOver checks by the developer or a tester; the suggested checklist is in the M07-T03 Increment 4 record | `docs/IMPLEMENTATION_PLAN.md` M06-T02, M06-T03, M07-T03 Increment 4 | Developer (manual) |
| Safari/VoiceOver list semantics — addressed in markup (`role="list"`, a zero-width marker for the search list) and guarded by a unit test; **unverified on Safari** | `docs/IMPLEMENTATION_PLAN.md` M07-T03 Increment 4 | Developer (manual) |
| Dependency security dispositions (the recorded audit findings) | `docs/IMPLEMENTATION_PLAN.md` M06-T02 | M07-T02 |
| Firefox, Safari, and iOS behavior: Firefox and desktop Safari **unverified**. **iOS Safari on iPhone, installed from the home screen: 8 functional checks passed 2026-11-30** (developer-run, manual; no automated iOS coverage). Automated evidence is Chromium only | Specification 7 §10.3; M06-T05; recorded under M07-T05, M07-T06, and M07-T07 (2026-11-28) | M07-T05 (verify), M07-T06 (document), M07-T07 (submission check) |
| Response compression and hashed-asset caching (M07-T04): the current Express server sends assets and API JSON **uncompressed** (initial JS 854 kB transferred; 254 kB gzip-equivalent) with `Cache-Control: public, max-age=0` on hashed assets. Configure, preferring hosting configuration over new dependencies, and **verify on the deployed origin**: actual `Content-Encoding`, transfer sizes, and caching headers. Preserve the API's `private, no-store`, the authentication and shared-trip headers, and the service worker's shell-only precache and exclusions. **2026-11-28 (M07-T05 Increment 1):** hashed `/assets/*` files are now `public, max-age=31536000, immutable` and all other paths are unchanged (`backend/tests/asset-caching.integration.test.ts`). Compression is left to Render's proxy (no dependency).
- Locally, Playwright passed 255 of 255, including service-worker install, offline, and precache against the real server with the new headers. The precache list matches the caching rule: 6 hashed entries are unrevisioned, and the 7 revisioned entries keep short caching.
- **2026-11-28 (Increment 1b):** the update-lifecycle test server now uses the production policy (`backend/src/static-cache-policy.ts`, shared with `app.ts`), and its headers are checked against the real server for every precached file. A new test passed: an update downloads only the changed files, unchanged hashed assets are not downloaded again, and the updated app works offline. **Locally verified.**
- **Deployed headers verified 2026-11-28** (Brotli compression and the caching policy, Step 8 A2; not repeated on later deployments). **Deployed application update verified 2026-11-30** (`a403de1`, developer-run: new-version notice, Update now, offline access afterwards; 2 of 2). The 2026-11-30 HEAD response does not reverify compression. | `docs/IMPLEMENTATION_PLAN.md` M07-T04, M07-T05 | M07-T05 Increment 2 |
| Deployment gates (M07-T05, Z1–Z10), all **open**. HSTS: the provider's header is observed, and a production-only header is added if it is absent. `AUTH_TRUSTED_PROXY_HOPS` is set from evidence, including a spoofed-header check, before registration opens. Password-reset email uses the **Gmail API** (Z5 as amended; Increment 1c; Brevo rejected because its onboarding requires a physical address shown in emails). The transport and authorization script are implemented and locally tested with synthetic credentials. Google Personal mode onboarding is done (developer). **Real Gmail OAuth authorization succeeded 2026-11-28** (developer-reported; credentials stored privately outside the repository). **Still unverified:** the Render configuration, and actual reset-email delivery and the full reset workflow on the deployed site. A **monthly reset-delivery check** runs alongside the monthly backup (`DEPLOYMENT.md` §8). The production import runs with backups before and after (separate authorization). A **restore rehearsal with a Neon-sourced production backup** is done to a separate database; for the first deployment, it must happen **before** that deployment.
- **One-time exception (developer decision, 2026-11-28):** no pre-migration backup for the initial migration of the verified empty production database. The empty baseline was developer-verified: `neondb`, owner role, PostgreSQL 17.x, 0 user tables, no unexpected extensions, PostGIS absent with 3.5.7 available.
- The first encrypted backup is taken and verified immediately after migrating.
- All later migrations keep mandatory pre-migration backups.
- **Restore compatibility (2026-11-28):**
  - The first rehearsal failed: the PostgreSQL 17.12 `pg_attver` option was rejected by a 17.5 target.
  - The fix was verified with synthetic data: restoring into `postgis/postgis:17-3.7` (PostgreSQL 17.12, digest `sha256:29619efa…8f7418`) gave zero errors and an exact match.
  - **The real backup's rehearsal PASSED 2026-11-28** (developer-verified). It used the original, unmodified post-migration backup with `-Image postgis/postgis:17-3.7`, and produced no errors, the full schema, 0 application rows, five passing smoke tests, and complete cleanup. **The restore-rehearsal gate for the initial deployment is CLOSED.**
  - **Backup and restore safeguards, required before the landmark import: IMPLEMENTED AND VERIFIED LOCALLY 2026-11-28 (Phase 2), awaiting acceptance and deployment.**
    - The default image is pinned to `postgis/postgis:17-3.7@sha256:29619efa…8f7418` (PostgreSQL 17.12).
    - The backup refuses a `pg_dump` older than the source and writes metadata.
    - The restore reads the source version from the archive header (old backups without metadata are supported) and refuses an older target before restoring.
    - Synthetic tests: a new backup and restore with zero errors; the backup guard refused 17.5; restore refused 17.5 in both modes, with 0 tables created; a metadata-free 17.5-made backup restored into 17.12.
  - **Backup and restore safeguards: deployed in `26a2671`, with both remote CI jobs passing.**
  - **HSTS:** implemented and locally verified. **Hosted 2026-11-28: absent (FAIL); the cause has not been investigated.** Unresolved; future work under the scope freeze. It does not block the import.
  - **Trusted client address (`CF-Connecting-IP`):** hosted verification 2026-11-28 did not pass and was reverted. **The final controlled retest on commit `2dba646` PASSED 2026-11-29** (developer-run): separate rate-limit rows for two independent networks keyed to their own addresses; a spoofed `CF-Connecting-IP` rejected by Cloudflare (403); a spoofed `X-Forwarded-For` ignored; no `no-trusted-ip` or fallback warning. `AUTH_CLIENT_IP_HEADER=cf-connecting-ip` with `AUTH_TRUSTED_PROXY_HOPS=0` is **retained by developer approval** and recorded in `render.yaml`.
  - **Hosted verification of `2dba646` (developer-run, 2026-11-29):** all nine topographic-refinement checks passed; the password-reset configuration probe returned 200 with the generic response; **all 22 authenticated production checks passed** (including the account, reset-email, offline overview-image, and trip-sharing checks); **neither password-reset nor share tokens appeared in the inspected Render logs**, and the personal email address was absent from the application logs. Scope: only the Render log views the developer inspected; Cloudflare's own logs are not visible to the account and were not reviewed.
  - **Registration and trip sharing: ENABLED by developer approval 2026-11-29** (`REGISTRATION_ENABLED=true`, `TRIP_SHARING_ENABLED=true` in `render.yaml`, so Blueprint Auto Sync keeps them). The ADR-014 decision 10 access-log gate is closed on the evidence above.
  - **Still unresolved (future work, not blocking the academic release):** HSTS remains **absent** on the hosted origin (observed 2026-11-28 and 2026-11-30; **accepted as a release limitation 2026-11-30**; not investigated); Firefox, desktop Safari, and screen-reader verification. ~~The deployed application-update check~~ passed 2026-11-30.
  - **Final hosted verification of `a403de1` (developer-run, 2026-11-30): CLOSED, 33 of 33 checks passed.** See "Recorded criteria".
  - **Verified earlier, not repeated on the latest deployment (correction 2026-11-30):** compression and caching headers were verified on the hosted application on **2026-11-28** (Step 8 A2: Brotli, 855,558 → 260,821 bytes; hashed bundle `public, max-age=31536000, immutable`; `/`, `/trips`, `/sw.js`, and the manifest `public, max-age=0`; API `private, no-store` on protected routes). The earlier entries saying they were unverified were inaccurate.
  - **Separate follow-up:** upgrading the local development and test database from 17.5.
  - The original local procedure passed 2026-11-28 on test data from a local, non-TLS source; Neon TLS dumps, Neon-specific objects, and real data are not yet shown. **Registration stays closed** (`REGISTRATION_ENABLED=false` in `render.yaml`; server-enforced, including direct API requests; implemented and verified locally in Increment 1b). It opens only after the proxy and password-reset gates pass **and** the developer explicitly authorizes it. Any temporary window for creating the developer's own test accounts is also authorized explicitly and recorded here. Trip sharing stays off. | `DEPLOYMENT.md` §6–§11; `docs/IMPLEMENTATION_PLAN.md` M07-T05 | M07-T05 Increments 2–3 |
| Physical iPhone performance and compatibility: **functional compatibility verified 2026-11-30** (installed PWA, 8 of 8 developer-run checks); **performance not measured** (only Chromium measured; 4× CPU throttling used as a slow-device approximation) | M07-T04 closure | M07-T05 |
| Native browser installation (Chrome/Edge, Android, iOS Add to Home Screen): **iOS Safari Add to Home Screen verified 2026-11-30** (developer-run, on the deployed origin); Chrome/Edge and Android installation **unverified**. The application no longer intercepts the browser's install event and shows no install control (Specification 6 OFF-INST-4); manifest and service-worker prerequisites are verified automatically; actual installation is not | `e2e/pwa-manifest.spec.ts`, `e2e/sw/native-install.spec.ts`; M07-T03 Increment 4 | M07-T05 (deployed HTTPS origin) |

## Resolved items

| Item | Resolution | Evidence | Date |
|---|---|---|---|
| CI verification of the Milestone 06 changes (M06-T02 obligation A3) — previously listed above as open | **Satisfied.** GitHub Actions run **#32** (ID 46058254428, `push` on milestone commit `b08acab`): the run and both jobs (`quality`, `regression`) succeeded, and every step reported success (API job and step metadata). **Exact remote test counts are unverified** — the job logs needed authentication (HTTP 403); the local counts are not CI-observed counts. Both Playwright projects are expected to run in CI from `playwright.config.ts`, not observed in CI output. | `docs/IMPLEMENTATION_PLAN.md`, Milestone 06 closure record | Accepted by the developer 2026-11-27 (corrected here at M07-T01, 2026-11-27) |

## Milestone 07 evidence (not release approval)

| Item | Status | Evidence | Date |
|---|---|---|---|
| M07-T01 cross-module integration and regression verification | **Accepted by the developer 2026-11-27** — task evidence, not a release-criterion status | `e2e/integration-journeys.spec.ts` (J1, J2a, J2b); `docs/IMPLEMENTATION_PLAN.md`, M07-T01 record | 2026-11-27 |
| M07-T02 security review | **Accepted by the developer 2026-11-27** (remote CI verification of the `ci.yml` changes pending the milestone push) — task evidence, not a release-criterion status | `docs/IMPLEMENTATION_PLAN.md`, M07-T02 record; security findings below | 2026-11-27 |
| M07-T04 performance review | **Complete — accepted by the developer 2026-11-28** (P4 skipped). Unthrottled local results meet every budget: discovery p95 ≤ 9.8 ms API and ≤ 5.1 ms DB; markers ≤ 89 ms after the response; longest task ≤ 65 ms; no avoidable duplicate tiles. **Exceeded under 4× CPU throttling:** initial marker render about 590 ms (budget 500 ms) and start-up tasks 315–402 ms (budget 200 ms), documented as slow-device limitations. Compressed bundle 254 kB vs **854 kB actually transferred** (no compression). Intermittent tests **not reproduced, not resolved**. Playwright no longer reuses a server it did not start. Task evidence, not a release-criterion status. | `docs/IMPLEMENTATION_PLAN.md`, M07-T04 records | 2026-11-28 |
| M07-T03 accessibility, usability, and visual design review | **Complete — accepted by the developer 2026-11-28** (Increments 1–4; the SC 2.5.8 map-marker exception approved) — task evidence, not a release-criterion status. Automated evidence only (axe-core in Chromium, keyboard and layout tests); no manual screen-reader verification; Chromium only. The application-provided install affordance is removed by developer decision (Specification 6 OFF-INST-4); native browser installation is left to the browser and is unverified. | `docs/IMPLEMENTATION_PLAN.md`, M07-T03 records; `e2e/accessibility.spec.ts`, `e2e/favorites-previews.spec.ts`, `e2e/sw/native-install.spec.ts` | 2026-11-28 |

## Security review findings and dispositions (M07-T02, 2026-11-27)

Accepting residual risk for **academic completion does not authorize production release**. Release still requires the developer's explicit authorization (Specification 7 §9).

| ID | Finding | Class | Disposition | Evidence |
|---|---|---|---|---|
| SEC-1 | Session tokens in the sign-in, registration, and `get-session` response bodies, contrary to Specification 3 §9.1 | Unmet requirement | **Corrected** (Better Auth `hooks.after`; ADR-007 amendment 2026-11-27) | `session-token-exposure.integration.test.ts`, `session-token-redaction.test.ts`, updated auth suites; negative control |
| SEC-2 | No `nosniff`, no framing protection, `X-Powered-By` advertised | Hardening gap | **Corrected** (three headers on every response; no comprehensive CSP) | `security-headers.integration.test.ts`; negative control |
| SEC-3 B | `fast-xml-parser` GHSA-474x-hrwr-fgx4 (low) | Dependency (production dependency, operator CLI only) | **Resolved** — 5.11.2 → 5.12.1 | audit before/after |
| SEC-3 C | `minimatch` GHSA-g3hv-75wg-m249 via the ESLint chain (moderate) | Dependency (development) | **Resolved** — eslint 10.16.0, typescript-eslint 8.74.0 | audit before/after |
| SEC-3 A | `effect` GHSA-7589-6fvf-x4pw (high) via `prisma` → `@prisma/config` (3 entries) | Dependency (development, CI, and deploy-time CLI; not in the request path) | **Accepted with rationale for academic completion**; the only fix is a Prisma 6.12 downgrade (not approved); re-check at M07-T05 and before any production release | audit after; `npm ls effect` |
| SEC-3 D | `glob` GHSA-3g3m-2fjr-6pw4 and `minimatch` GHSA-g3hv-75wg-m249 via `workbox-build` ← `vite-plugin-pwa` (4 entries, moderate) | Dependency (build-time) | **Accepted with rationale**; the only fix is a `vite-plugin-pwa` 1.1.0 downgrade | audit after |
| SEC-4 | CI actions on Node.js 20; ambiguous audit failure annotation | CI maintenance | **Corrected in `ci.yml`**; remote verification pending the M07 milestone push. The historical run #32 annotation keeps an **unverified origin** | local step simulation (four cases) |

**Unchanged by M07-T02:** the sensitive-location classification policy and OFF-GATE-1 (at the time a **release blocker**; *recorded **Pass** 2026-11-27 — see "Recorded criteria"*); trip-sharing production enablement; every deployment obligation (HTTPS and HSTS, Secure cookies on the deployed origin, trusted proxy hops, secrets, email provider, share-token access-log review, `TRIP_SHARING_ENABLED` off, tile provider; M07-T05); the accepted offline limitations (OFF-FAIL-6, OFF-OUT-11, DR-5, and the others listed below); Chromium-only browser evidence.

**Accepted Milestone 06 limitations to document for release (Specification 7 §8):** OFF-OUT-11
interrupted sign-out request risk; DR-5 browser-shutdown limitation; S1 conservative ordering;
suspended tabs and best-effort cross-tab notices; browser eviction and persistent-storage limits;
blocked-deletion limitations; quota behavior verified only with injected errors; Chromium-only
browser evidence; no physical-erasure guarantee for offline copies.

**Accepted limitation added 2026-11-28 (M07-T05 Increment 1c corrective follow-up; Specification 6
OFF-OUT-1 clarification and OFF-FAIL-6; ADR-007 amendment):**
- A reload or browser termination that interrupts sign-out before its intent is durably recorded
  may lose the sign-out initiation, and the existing server session may remain valid.
- Immediate in-memory blocking is not durable initiation or a confirmed server sign-out, and a return
  to an ordinary signed-in state is not a successful sign-out.
- Once the intent is durable, interrupted cleanup keeps the existing conservative protection and
  recovery.
- Minor, non-blocking UX observation (unchanged): "Some offline copies … couldn't be removed" can
  appear when only the account marker remained.
