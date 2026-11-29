---
name: spec-driven-development
description: Plan and implement Tennessee Natural Landmarks Explorer tasks against approved specifications and ADRs, with explicit approval gates and traceable verification.
---

# Spec-driven development

Use this skill when planning, implementing, reviewing, or verifying any project task.

1. Read repository `CLAUDE.md` first, then the relevant approved specification(s), ADRs, and implementation-plan task. Confirm files and versions actually exist; do not assume a draft is approved.
2. Before changing anything, present a bounded plan: task ID, requirements and acceptance criteria, affected files, dependencies, tests, risks, and unresolved decisions. **Stop for explicit user approval.** Planning approval is not permission for unrelated work.
3. Treat approved specs and ADRs as authoritative. If requirements conflict, are missing, or depend on an unresolved policy, flag the conflict and ask for a decision; do not silently invent policy.
4. Implement only the approved scope. Preserve existing architecture and user data. Avoid unrelated refactors, dependency changes, and infrastructure provisioning.
5. Verify with relevant automated tests and manual checks. Report exact commands run and their outcomes; never claim a test passed if it was not executed.
6. Summarize changed files, requirement coverage, remaining gaps, and any documentation updates. Stop after the approved task; do not automatically begin the next task.

## Project-specific guardrails

- Never persist session tokens, passwords, or password-reset tokens in localStorage, sessionStorage, or IndexedDB. Use server-managed sessions with HttpOnly, Secure, SameSite cookies and derive user IDs from authenticated server context; never trust client-supplied user IDs for authorization.
- Apply the unified service-layer sensitive-location guard before serializing public discovery, review, or shared-trip responses and before producing landmark data eligible for IndexedDB offline snapshots. For inactive or sensitive landmarks, return the generic 404 or explicitly permitted redacted summary/placeholder required by the approved endpoint specification; never leak coordinates, exact descriptions, or restricted metadata.
- Never publish sensitive-site coordinates or location metadata without applying the approved redaction mechanics. Classification follows the approved source-based policy (ADR-015, adopted 2026-11-27; see `specs/README.md`): `PUBLIC` only for landmarks of an explicitly approved source (configured in `backend/src/import/approved-sources.ts`) unless a specific restriction is known, `UNREVIEWED` for new or unapproved sources, and `SENSITIVE` always takes precedence and is never overwritten. Adding an approved source requires an explicit developer decision; never infer approval from GPX metadata or from a file's presence.
- FR-13 offline saved data is independent of FR-14. Offline map-tile downloads (FR-14) were deferred by developer decision on 2026-10-30, after the M00-T06 feasibility check; no tile provider is selected. Do not implement, advertise, or plan offline map-tile functionality: reconsidering FR-14 or selecting a provider requires explicit developer approval (Specification 6 §7.4). Narrow exception (approved 2026-11-29, M07-MAP): one static USGS `USGSTopo` overview image per explicitly saved copy (Specification 6 §7.5). Never store tiles, build interactive offline maps, or prefetch.
- GPX source files are immutable; import behavior must preserve stable landmark identities and user relationships.
- Production deployment requires a deliberate manual action after CI succeeds.
