# Tennessee Natural Landmarks Explorer
## Specification 7 — Deployment, Testing, and Release Readiness

**Status:** Approved specification; implementation requires separate task authorization  
**Version:** 1.0 — October 29, 2026 *(amended November 28, 2026 — M07-T05: provider-independent production database, backup, and restoration requirements, §§2, 7, 10.4.1; developer decisions Z1–Z10)*  
**Scope:** M00 foundation, M07 release; cross-cutting verification of FR-01–FR-14  
**Related ADRs:** ADR-001 through ADR-009, particularly ADR-008 and ADR-009

---

## 1. Objective and boundaries

Define a repeatable, secure deployment and a measurable release gate for the Tennessee Natural Landmarks Explorer. This specification does not replace the six approved feature specifications, the implementation plan, or ADRs. Where they conflict, the developer must flag the conflict for approval rather than silently choose an interpretation.

**Target:** feature-complete by December 1, 2026; release verification December 2–4, 2026. These are planning targets, not permission to bypass release gates.

## 2. Deployment architecture

- Production uses a Render-hosted Node.js/Express service that serves the built React/Vite frontend and versioned `/api/v1/*` endpoints from the same origin, consistent with ADR-008.
- Better Auth routes remain available at their approved `/api/auth/*` paths. Static assets, PWA manifest, service worker, and `/health` must be served correctly. The SPA fallback must be last and must never turn unknown API paths into HTML responses.
- PostgreSQL with PostGIS stores application data. Prisma is the schema/migration authority; raw parameterized spatial SQL is isolated in the data-access layer.
- Verify that the chosen database provider and plan support PostGIS, connection limits, encrypted connections, and the required extensions, and record its backup facilities, before provisioning production infrastructure *(amended November 28, 2026; previously "Render's chosen database tier"; see §10.4.1)*.
- Build and start commands, Node version, environment variables, and database migration steps must be documented and reproducible. No secrets may be committed.
- Production secrets, Better Auth secret, canonical origin, database URL, and password-reset email credentials must be supplied through protected environment configuration.
- HTTPS is required in production; authentication cookies use appropriate `Secure`, `HttpOnly`, and `SameSite` settings.
- Production startup must fail clearly on missing critical configuration. The application must not run against a production database with an unapproved schema state.

## 3. Environments and database changes

- Development, automated test, and production data must be isolated. Tests must never use production credentials or a production database.
- CI spatial/integration tests must run against a real PostgreSQL/PostGIS instance, not SQLite or a mock pretending to support PostGIS.
- Schema changes are committed as Prisma migrations and applied using a documented, noninteractive production migration procedure.
- The GPX import is a separate, explicitly authorized CLI operation, not an automatic side effect of web-service startup. Its preflight, global transaction, retirement safeguards, and approval gates remain governed by Specification 1.
- Document how to back up the database before consequential migrations/imports and how to restore service following a failed deployment. Do not assume a migration can always be reversed automatically.
- Use a minimal seed/test dataset for automated tests; production import uses the approved eight-file inventory.

## 4. CI quality gates

GitHub Actions shall run on pull requests and the main branch:

1. Dependency installation from committed lockfiles.
2. Formatting verification (Prettier) and linting (ESLint).
3. TypeScript type checks for frontend, backend, and applicable CLI code.
4. Frontend and backend unit/component tests (Vitest and React Testing Library where applicable).
5. API integration tests (Supertest), including real PostGIS-backed tests.
6. Production frontend and backend build verification.
7. A limited Playwright browser smoke suite in a suitable test environment.

A failed required check blocks merging or release. Secrets must not appear in logs or artifacts. CI configuration should cache dependencies without caching secrets. Dependency/security scanning is recommended; any critical known vulnerability affecting a deployed code path must be assessed and resolved or explicitly accepted before release.

## 5. Minimum automated regression coverage

The release test suite must demonstrate the following behaviors, with exact expected responses defined by the approved feature specifications:

| Area | Minimum verification |
|---|---|
| GPX import | Source mapping, duplicate handling, idempotence, identity stability, false-retirement prevention, reactivation, global rollback, threshold approvals |
| Discovery | Map/list consistency, partial search, multi-category filters, explicit search-this-area, pagination/truncation, proximity, URL restoration |
| Authentication | Registration/login/logout, protected endpoints, account isolation, password-reset expiry/single use, all-session revocation, CSRF rejection |
| Favorites | Add/remove idempotence, owner-only access, pagination, retired-landmark placeholders |
| Reviews | Whole-star validation, rating-only submission, uniqueness, author-only edits/deletes, public aggregation, retirement/sensitivity guards |
| Trips | Owner-only CRUD, 25-stop limit, duplicate conflict, ordering/version conflict, share-token rotation/revocation, public stop redaction |
| PWA/offline | Installable build, explicit offline saves, storage caps, manual refresh, account marker cleanup, offline fallback, no offline mutations |
| Accessibility | Keyboard navigation, labeled controls, focus management, list equivalent to map, representative automated and manual checks against WCAG 2.2 AA target |

Security tests must verify that a user cannot access another user's favorites, reviews management, or private trips by changing identifiers. Public APIs must not reveal restricted landmark coordinates through alternate endpoints, error responses, caches, or shared-trip payloads.

**PWA/offline browser verification projects** *(amendment of November 25, 2026 — M06-T01, developer decision D16; accepted by the developer November 25, 2026, together with Specification 6 v1.1 §12.12; previously proposed and awaiting final review)*:

- All existing Playwright browser tests (165 at the Milestone 05 baseline) and their assertions are preserved. The existing regression project may block service workers so that its request interception continues to work.
- A separate, service-worker-enabled browser-test project runs against the actual production build and verifies:
  - application-shell precaching;
  - offline navigation;
  - service-worker updates;
  - authentication and sign-out behavior;
  - representative existing API operations;
  - shared-trip navigation and its response headers;
  - cache exclusions;
  - account isolation;
  - offline snapshot behavior;
  - relevant failure and recovery scenarios.
- Both projects must ultimately participate in required regression verification (§4 item 7 and this section).
- Playwright configuration, CI workflows, and test files are changed only in later approved Milestone 06 tasks, not in M06-T01.
- Automated accessibility scans in either project are evidence, not complete WCAG conformance.

## 6. Release smoke tests

On the deployed production-like build, manually verify at least:

1. Home page and deep links load over HTTPS; refresh on a nested SPA route works.
2. Static assets, manifest, service worker, `/health`, and API routes respond with correct content types and statuses.
3. Map, accessible list, category filters, name search, landmark details, and proximity work in the latest stable Chrome, Firefox, and Safari, with mobile browser testing where available. Record platform limitations when Safari or mobile devices are unavailable in CI.
4. A test user can register, sign in, reset a password through the configured email service, and sign out.
5. Favorites, ratings/reviews, and private trip creation/editing persist across sessions.
6. A shared trip is read-only; token revocation works; restricted stops are redacted.
7. The app installs where supported; previously saved structured data can be read offline; sign-out blocks app access to prior offline data.
8. Browser console, server logs, and network traces show no uncaught critical errors or leaked credentials/tokens.
9. Database migrations and the approved production GPX import have been verified against expected record counts.

Run the smoke suite after deployment, not only against a developer workstation.

## 7. Cross-cutting release blockers

The following must be resolved before enabling affected production features:

- **Sensitive-location policy:** establish how `sensitivity_status` (`UNREVIEWED`/`PUBLIC`/`SENSITIVE`) is assigned, who can change it, how public API responses and offline snapshots respond to newly restricted landmarks, and how existing data is handled. Until resolved, do not publish potentially sensitive coordinates through discovery, reviews, shared trips, or offline exports; treat `UNREVIEWED` the same as `SENSITIVE` for disclosure purposes.
- **Better Auth compatibility:** verify selected package/version supports the approved session renewal, password-reset, revocation, and Prisma model requirements. Adapt implementation only through documented approval if a mismatch is found.
- **Email delivery:** choose and configure a production-capable password-reset provider, with domain/origin verification and secure secret storage.
- **Tile licensing:** complete M00-T06 provider evaluation. FR-14 remains conditional. Do not implement persistent tile downloads against public OSM tile servers or another provider without explicit permission. *(Clarification, November 25, 2026 — accepted by the developer November 25, 2026: the M00-T06 evaluation is complete and FR-14 was formally deferred by the developer on October 30, 2026; see §10.4.2. The prohibition on persistent tile downloads stands. A production tile provider for the interactive online map is still unselected; ADR-004 approves the current tile service for development and demonstration only, so that selection remains a release prerequisite.)*
- **Infrastructure feasibility:** confirm the chosen providers' PostGIS support, resource limits, and behaviour at each limit, and a workable, verified backup/restore approach (§10.4.1) *(amended November 28, 2026; previously "Render/PostGIS support … for the chosen tier")*.

A blocked conditional feature may be deferred only by an explicit recorded scope decision; it must not be presented as delivered.

## 8. Operational readiness

- `/health` is a readiness endpoint that checks both the application and database connectivity. Return HTTP `200` only when the service can handle requests and a bounded database connectivity check succeeds; otherwise return HTTP `503`. Responses must not expose credentials, connection strings, SQL, or personal information. A lightweight process-only liveness check may be provided separately if required by hosting configuration; it must not be mistaken for readiness.
- Server logs capture actionable errors without logging passwords, reset tokens, full session cookies, or unnecessary precise user locations.
- Define basic incident handling: where to check Render logs, how to restart/redeploy, how to restore from backup, and how to roll back application code safely.
- Document known limitations and browser support, including offline storage eviction and differences in PWA installability.
- Record the deployed commit/version, migration state, source-data import summary, and release date.

## 9. Release acceptance and sign-off

Release may be approved only when:

- All six approved feature specifications have their required acceptance tests completed, except explicitly approved conditional deferrals.
- Required CI checks are green on the release commit.
- Production-like smoke tests pass and critical user journeys work on desktop and mobile.
- No unresolved critical security, privacy, data-loss, or authorization defect remains.
- Production configuration, migrations, backup/restore steps, and import outcomes are documented.
- Sensitive-location policy and password-reset email delivery are resolved for features exposed publicly.
- FR-14 has a documented **supported-and-tested** or **formally deferred** decision following M00-T06. *(Clarification, November 25, 2026: the formally deferred decision is recorded — §10.4.2. The release checklist records FR-14 as **Deferred with approval**, and the release must not present offline map downloads as delivered.)*
- The developer explicitly authorizes release after reviewing the evidence.

A release checklist shall record each criterion as **Pass**, **Fail**, **Deferred with approval**, or **Not applicable**, with evidence links and an approver. Failed mandatory criteria cannot be waived implicitly.

## 10. Approved operational defaults and remaining release decisions

### 10.1 Approved deployment trigger

Production deployment is **manual and requires passing CI checks** for the exact commit to be released. A successful push to `main` shall not by itself trigger a production deployment. If Render is connected to GitHub, disable automatic production deployment or configure equivalent manual gating. Record the deployed commit and the person approving deployment. Manual deployment does not bypass the post-deployment smoke tests or final release sign-off.

### 10.2 Approved readiness health check

The `/health` endpoint shall verify both application readiness and database connectivity, using a bounded timeout. It returns `200 OK` when ready and `503 Service Unavailable` otherwise. It must not disclose secrets, database internals, or personal information. The implementation may provide a separate process-only liveness endpoint if operationally necessary; readiness and liveness must have distinct documented semantics. Tests must verify both healthy and database-unavailable cases.

### 10.3 Approved browser baseline

The target browser baseline is the **latest stable Chrome, Firefox, and Safari**, including mobile testing where available. Automated Playwright coverage should exercise Chromium, Firefox, and WebKit where feasible; these are test engines and do not replace real Safari/mobile checks. At least one practical mobile-viewport smoke test is mandatory. Record the actual browser versions, devices/emulators, test results, and any environmental limitations. A browser-specific critical defect in a supported user journey blocks release unless the developer explicitly approves a documented scope change.

## 10.4 Release Dependencies and Final Operational Decisions

### 10.4.1 Production PostgreSQL, PostGIS, and Recovery (provider-independent)

*(Amended November 28, 2026 — M07-T05, developer decisions Z1 and Z7. Replaces the original first bullet, preserved below as struck text. The provider-specific paid-plan requirement is replaced by provider-independent persistence, security, backup, and restoration requirements; no data-protection requirement is weakened.)*

- ~~Production shall use a paid Render PostgreSQL compute plan that supports the required PostgreSQL version, PostGIS extension, and Render's backup/recovery facilities. The exact compute plan, storage allocation, workspace plan, and recurring cost shall be verified and explicitly approved before provisioning; this specification does not select a paid tier or authorize spending.~~
- **Persistence:** production uses managed PostgreSQL with PostGIS at the major version used in CI (PostgreSQL 17), on a plan that does **not expire, delete, or archive-without-automatic-restore data for inactivity**. **Temporary compute suspension** (scale to zero, or suspension at a usage quota) is acceptable when it preserves the data and resumes automatically or at the next quota period. **Data expiration or deletion is not acceptable.** Connections require TLS. The plan's limits and the documented behaviour at each limit are recorded before provisioning.
- **No unapproved charges:** the plan must not be able to bill without explicit developer approval (no payment method on file, or an enforced $0 spending cap). Accounts are owned by the developer with personal credentials.
- **Backups (provider-independent):** logical backups (`pg_dump` custom format) are taken before every migration, import, or deployment and at least monthly while the application is in use. They are encrypted, stored outside the hosting provider, never committed to the repository or stored in CI artifacts, and protected as personal data (they contain account email addresses, password hashes, and session records). At least the three most recent backups, and each pre-change backup until superseded by a verified later one, are retained.
- **Provider recovery features** (point-in-time recovery, history, branches) may be used but are **not relied on** as the backup; their actual retention window is recorded.
- **Restoration:** a documented procedure restores a backup to a **separate** database and validates it by migration state, row counts, `SELECT PostGIS_Version();`, and an application smoke test against the restored copy. A successful nonproduction restoration rehearsal is a release gate and is repeated after a provider change or a PostgreSQL major-version change.
- **Portability:** the documented procedure covers moving to another PostgreSQL/PostGIS provider (restore, then change the connection string).
- The deployment verification shall confirm `CREATE EXTENSION IF NOT EXISTS postgis;` can be applied using the approved migration/provisioning procedure, and shall verify the installed extension with `SELECT PostGIS_Version();`.
- Before launch, document recovery procedures in `DEPLOYMENT.md` (or `README.md`): ~~Render~~ the provider's point-in-time recovery or history (where available), creation/download of a logical export, recovery to a separate database, validation, and application connection-string cutover. Never rehearse destructive restoration against the live production database. *(Amended November 28, 2026: provider-neutral wording.)*
- Confirm and record the actual recovery window and backup capabilities for the selected ~~paid compute and workspace plans~~ provider plan *(amended November 28, 2026)*. A daily logical export is not assumed to be automatic; the backup schedule required above is implemented with documented, reusable tooling and its restoration is tested.
- A successful nonproduction restore rehearsal is a release gate.

### 10.4.2 FR-14 Offline Map Downloads

- FR-13 (installable PWA and explicitly saved structured landmark/owned-trip snapshots) is required for Phase 1 and may be implemented independently.
- FR-14 (bounded offline map downloads) remains **conditional on M00-T06**, the tile-provider feasibility study. It is not authorized for implementation until provider licensing, offline caching permissions, pricing/quotas, storage constraints, and a developer-approved feasibility decision are documented.
- If M00-T06 finds no feasible option, record an explicit Phase 1 deferral without blocking FR-13 or the remainder of the release.
- **Phase 1 deferral record** *(clarification, November 25, 2026 — M06-T01 Increment 1; accepted by the developer November 25, 2026)*: M00-T06 (October 30, 2026) found offline map downloads feasible only with significant constraints and could not confirm from public documentation that any provider's terms permit them in a web PWA. The developer **deferred FR-14 for Phase 1 on October 30, 2026**. No tile provider is selected; Stadia Maps remains a research candidate only. FR-13 is unaffected and remains required. Milestone 06 task M06-T04 is recorded as Deferred. Reconsidering FR-14 or selecting a provider requires a new, explicit developer decision. Evidence: `docs/IMPLEMENTATION_PLAN.md` M00-T06; Specification 6 §7.4. *Amendment (November 29, 2026, M07-MAP, MAP-1; approved by the developer):* FR-14 stays deferred. Saved FR-13 copies may include one static USGS `USGSTopo` overview image (Specification 6 §7.5, AC-42 to AC-46), so the release checklist records this as **static overview images delivered; offline map regions deferred**. Persistent tile downloads remain prohibited.

### 10.4.3 Unified Sensitive-Location Disclosure Policy

- The authoritative database field `landmark.sensitivity_status` (`UNREVIEWED`/`PUBLIC`/`SENSITIVE`) shall default to `UNREVIEWED`, a conservative, explicitly documented classification process. The application shall not infer that an unreviewed (`UNREVIEWED`) location is safe to disclose solely because it exists in a GPX source.
- Landmarks whose `sensitivity_status` is `SENSITIVE` or `UNREVIEWED` may appear in public text-based discovery by display name and category only; `UNREVIEWED` and `SENSITIVE` remain distinct classification states for review-workflow purposes, but both require the same location and sensitive-metadata redaction until a landmark is explicitly classified `PUBLIC`. Public APIs shall omit or null precise coordinates, bounding-box/map geometry, county, exact descriptions, source/access metadata, and other fields that reveal precise location for either state. Such landmarks shall not produce public map markers, proximity results that reveal position, or downloadable coordinates.
- Public reviews endpoints for sensitive or inactive landmarks shall return the same generic `404` response as an unknown landmark, consistent with Specification 4.
- Publicly shared trips shall redact sensitive or inactive stops to an unavailable placeholder, retaining only non-identifying stop order and an opaque stop identifier; never expose the landmark ID if it enables an otherwise restricted lookup.
- Offline exports and IndexedDB snapshots shall not contain sensitive landmark coordinates or identifying location metadata. Previously cached snapshots cannot be remotely guaranteed erased: on the next online refresh, purge or redact newly restricted data, and document this limitation. Offline-only copies may remain stale until the device reconnects.
- The GPX importer shall preserve the existing `sensitivity_status` value (`UNREVIEWED`, `PUBLIC`, or `SENSITIVE`) on updates, retirements, and reactivations in all cases; source import shall never silently reset or alter this field.
- Enforce disclosure rules centrally in the service/data-serialization layer and test all public surfaces, including search, detail, reviews, public trip sharing, and offline export. Do not rely on frontend hiding alone.
- Before public launch, the developer shall approve a classification process, initial review of the source dataset, and tests demonstrating that sensitive coordinates are not disclosed.

*Amendment of November 27, 2026 (trusted-source classification; ADR-015; developer decisions C1–C6). It governs where it differs from the bullets above, which are preserved as history:*
- **Classification process (approved).**
  - `PUBLIC` — intentionally published by an **explicitly approved source**, unless a specific restriction is known.
  - `UNREVIEWED` — new or unapproved sources; it remains the database default and is still never inferred to be safe merely because a GPX file contains it.
  - `SENSITIVE` — an identified reason to restrict disclosure.
- **Approved source:** Tennessee Landforms (https://tnlandforms.us/landforms/, compiled by Tom Dunigan), configured in code (`backend/src/import/approved-sources.ts`) and keyed by the importer's source file, not by editable GPX metadata.
- **Initial dataset classification:** a source-level decision replaces per-landmark review. The eligible `UNREVIEWED` landmarks from the approved source files are classified `PUBLIC` once, in a guarded operation; existing `SENSITIVE` values are untouched. Source-labelled `private` and uncertain (`?`) landmarks are not restricted for those reasons alone.
- **Importer:** a **new** landmark from an approved source is inserted as `PUBLIC`, and any other new landmark as `UNREVIEWED`. The preservation bullet above still governs updates, retirements, and reactivations: an existing classification, including `SENSITIVE`, is never altered by an import.
- **Visitor guidance and attribution:** every coordinate-bearing view credits the source and states that published coordinates do not establish legal public access, that landowner permission is required on private property, that coordinates may be approximate, and that some locations may be difficult or unsafe to reach; landmark-specific private-property and uncertainty notices are shown where the imported fields indicate them.
- **Offline distribution:** `PUBLIC` coordinates may be stored only in explicitly saved, account-scoped snapshots under Specification 6's existing retention, refresh, and invalidation rules; saved coordinates may be outdated while the device is disconnected (accepted limitation).
- **Tests:** the existing disclosure suites for `SENSITIVE` and `UNREVIEWED` landmarks remain required and unchanged.
- **Release gate:** the §9 sensitive-location criterion is recorded as **Pass** only after this policy's implementation and the dataset classification are verified and the developer accepts them.

---

**End of Specification**
