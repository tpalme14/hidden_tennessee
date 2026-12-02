# Tennessee Natural Landmarks Explorer — Specification Index

This index lists the feature specifications under `specs/` and their current approval status.
Specifications define *what* the system must do; `.claude/skills/` define *how* engineering
work is performed; `docs/DECISIONS.md` records *why* architectural choices were made.

**Do not implement against a specification that is not marked Approved below.**

| # | Specification | File | Version | Status | Related ADRs |
|---|---|---|---|---|---|
| 1 | Landmark Data and GPX Import | `LANDMARK_DATA_IMPORT_SPEC.md` | 0.3 | **Approved** (2026-10-29) | ADR-003, ADR-005, ADR-009 |
| 2 | Landmark Discovery, Search, Filtering, and Profiles | `LANDMARK_DISCOVERY_SPEC.md` | 1.0 | **Approved** (2026-10-29). §9.4 (retired-landmark profile page) resolved: a generic "Landmark unavailable" page, no location metadata exposed. Sensitive-location classification (§9.5): **resolved** by the ADR-015 source-based policy (adopted 2026-11-27; release-checklist criterion Pass). | ADR-001–004, ADR-009 |
| 3 | Authentication and Favorites | `AUTHENTICATION_FAVORITES_SPEC.md` | 0.3 | **Approved** (2026-10-29). Authentication implemented (M03-T02, M03-T03); favorites backend implemented and verified (M03-T05, Complete 2026-11-20); favorites UI implemented and verified (M03-T06, Complete 2026-11-20; committed as `c34d161` and verified by GitHub Actions run #24). Milestone 03 formally closed 2026-11-20. Verification disposition in §11.1 (non-normative, added 2026-11-20). Sensitive-location classification (§10.3): **resolved** by the ADR-015 source-based policy (adopted 2026-11-27; release-checklist criterion Pass). | ADR-001–003, ADR-006–009 |
| 4 | Landmark Ratings and Reviews | `RATINGS_REVIEWS_SPEC.md` | 1.1 | **Approved** (v1.1, 2026-11-21; amends v1.0 of 2026-10-29, whose replaced text and amendment history are in §12). v1.1 aligns the review routes and error codes with ADR-012, adds the authenticated own-review lookup, and defines Unicode code-point body validation (M04-T01; ADR-013). Sensitive-location classification (§10.2.3): **resolved** by the ADR-015 source-based policy (adopted 2026-11-27; release-checklist criterion Pass). | ADR-001–003, ADR-005, ADR-006, ADR-008, ADR-009, ADR-011–013 |
| 5 | Trip Planning and Management | `TRIP_PLANNING_SPEC.md` | 1.1 | **Approved** (v1.1, 2026-11-23; amends v1.0 of 2026-10-29, whose replaced text and amendment history are in §11), including public read-only trip sharing (see `docs/PROJECT_PLAN.md` FR-12). v1.1 aligns the trip API with ADR-011/ADR-012 conventions and defines the trip-name Unicode rule, transactions and the deferrable position constraint, read-time redaction in owner and shared views, straight-line distances, the map, and a production sharing release gate (M05-T01; ADR-014). Sensitive-location classification (§10.5): **resolved** by the ADR-015 source-based policy (adopted 2026-11-27; release-checklist criterion Pass); production sharing is also gated on the share-token access-log review (§10.6, v1.1). | ADR-002, ADR-003, ADR-006, ADR-007, ADR-009–014 |
| 6 | Offline Access and Progressive Web App | `OFFLINE_PWA_SPEC.md` | 1.1 | **Approved** (v1.1, 2026-11-25; amends v1.0 of 2026-10-29, whose text is preserved in §1–§10 with the amendment history in §11 — §12 governs where it refines, narrows, or supersedes v1.0 provisions, per §12.16). v1.0 was approved for FR-13 (installable PWA; explicit offline saves). FR-14 (offline map downloads) was conditional on M00-T06 feasibility, by design, and was **deferred by the developer on 2026-10-30**; no tile provider is selected, and reconsideration requires explicit developer approval (deferral record in §7.4 and §11; clarification of 2026-11-25, accepted by the developer 2026-11-25; not a new version). FR-13 remains in Milestone 06 scope. **v1.1 — Approved 2026-11-25 (M06-T01; §12):** account- and lifecycle-scoped snapshots, offline sign-out intent and recovery, authoritative redaction precedence, storage-failure handling (including the approved D22 device-wide `localStorage` safety-lock exception), fail-closed cross-tab coordination, snapshot field contracts with unavailable landmark and trip markers, and acceptance criteria AC-1–AC-39 with traceability. Sensitive-location classification (§9.8): **resolved** by the ADR-015 source-based policy (adopted 2026-11-27; release-checklist criterion Pass). | ADR-004, ADR-007, ADR-008, ADR-009 |
| 7 | Deployment, Testing, and Release Readiness | `DEPLOYMENT_TESTING_RELEASE_SPEC.md` | 1.0 | **Approved** (individual task implementation still requires separate authorization) | ADR-001–009 |

## Unresolved cross-specification dependencies

- **Sensitive-location classification policy — ADOPTED 2026-11-27 (ADR-015; developer decisions
  C1–C6); implemented, verified, and accepted 2026-11-27 — release-checklist criterion Pass.**
  - **Policy:** classification is source-based. `PUBLIC` = intentionally published by an
    explicitly approved source unless a specific restriction is known; `UNREVIEWED` = new or
    unapproved sources (default); `SENSITIVE` = identified reason to restrict, never overwritten.
    The approved source is Tennessee Landforms.
  - **Governing text:** Spec 7 §10.4.3 (amendment), Spec 2 §9.5 (amendment), Spec 6 §12.13
    OFF-GATE-1 (policy statement), and Spec 1 §5 (importer insert rule). The "remain unresolved
    and release-blocking" phrases still in Specs 2–6 refer to this policy and are governed by
    those amendments; the table above was corrected to the current status on 2026-11-30
    (documentation correction, developer-authorized). The redaction mechanics are unchanged.
  - **Release gate:** recorded **Pass** on 2026-11-27, after the implementation and the dataset
    classification were verified and the developer accepted them (`docs/RELEASE_CHECKLIST.md`).
- *History (superseded 2026-11-27):* **Sensitive-location classification policy** (Specs 1–7): the *mechanics* of enforcing
  sensitive/inactive-landmark redaction are approved and specified consistently across every
  document. The actual classification criteria and an initial review of the dataset against
  them are **not** approved and remain release-blocking per Spec 7 §7/§9/§10.4.3. Approving
  the redaction mechanics is not the same as approving a classification policy — no specific
  landmark has been classified sensitive or confirmed safe to disclose.
- **Persistent offline distribution** — *addressed 2026-11-27 by the OFF-GATE-1 policy statement in
  Spec 6 §12.13 (decision C5): `PUBLIC` coordinates may be kept only in explicitly saved,
  account-scoped snapshots under the existing retention, refresh, and invalidation rules, and may
  be outdated while disconnected.* Original record (Spec 6 §9.8; v1.1 clarification §12.13,
  approved 2026-11-25, developer decision D9 of 2026-11-25): before production release, the sensitive-location
  classification policy must also explicitly decide whether, and under what retention and
  revocation expectations, `PUBLIC` coordinates may be persisted on user devices in offline
  snapshots. A `PUBLIC` classification by itself does not resolve this. Verification continues
  with guarded synthetic `PUBLIC` fixtures; no coordinate feature flag is introduced.
- **Public trip sharing** (Spec 5): approved, and now reflected in `docs/PROJECT_PLAN.md`
  FR-12 and §5.1. Spec 5 v1.1 (approved 2026-11-23) adds a production release gate (§10.6).
  **The gate was closed on 2026-11-29 after verification** (documentation corrected
  2026-11-30):
  - the sensitive-location classification policy was resolved (ADR-015; release-checklist
    criterion Pass, 2026-11-27);
  - the share-token access-log review passed: no share token appeared in the Render log views
    the developer inspected (Cloudflare's own logs are not visible to the account and were not
    reviewed);
  - the developer approved enabling sharing, and `TRIP_SHARING_ENABLED=true` is recorded in
    `render.yaml`.

  Hosted sharing checks passed on 2026-11-29 and again on 2026-11-30. The setting still enforces
  the gate in code, with production defaulting to off unless it is set.
- **Production hosting** (Spec 7 §10.4.1 as amended 2026-11-28; ADR-008 amendment, developer
  decisions Z1–Z10): **resolved** by the approved $0 architecture: a Render Free web service and
  an external Neon Free PostgreSQL 17 database with PostGIS, with encrypted off-provider backups
  and a verified restoration rehearsal (`DEPLOYMENT.md`). *Superseded text (corrected
  2026-11-30):* "production requires a paid Render PostgreSQL plan; the specific tier and cost
  are not yet selected or approved."

## Specification approval requirements

A specification must be explicitly marked **Approved**, with its version and date recorded,
before any implementation task may proceed against it. Draft and candidate specifications may
be read for planning purposes but are not authorization to implement, consistent with
`CLAUDE.md` and the `spec-driven-development` skill.
