# Tennessee Natural Landmarks Explorer

**Hidden Tennessee**: an ITIS 5010 final project in AI-assisted software engineering. The six
required README sections come first; setup, testing, deployment, and reference material follow
in the [appendix](#appendix-developer-guide).

| Section                                                                                        | Status                                  |
| ---------------------------------------------------------------------------------------------- | --------------------------------------- |
| [1. Project Overview](#1-project-overview)                                                     | Complete                                |
| [2. Architecture Summary](#2-architecture-summary)                                             | Complete                                |
| [3. AI Models and Tools Used](#3-ai-models-and-tools-used)                                     | Complete                                |
| [4. AI Engineering Analysis](#4-ai-engineering-analysis)                                       | Complete                                |
| [5. Engineering Reflection](#5-engineering-reflection)                                         | Complete                                |
| [6. Supporting Documentation and Context Files](#6-supporting-documentation-and-context-files) | Complete                                |
| [Appendix: Developer Guide](#appendix-developer-guide)                                         | Setup, testing, deployment, limitations |

## 1. Project Overview

A web application that helps hikers discover lesser-known natural landmarks across Tennessee:
waterfalls, natural arches, mountain balds and peaks, rock formations, sinkholes, lakes, and
other features. It was built for ITIS 5010 as an AI-assisted, plan-first engineering project.

- **Hosted application:** <https://hidden-tennessee.onrender.com> (Render Free; after 15 minutes
  without traffic the first request takes about a minute while the service starts).
- **Dataset:** 1,692 landmarks imported from eight GPX files published by Tennessee Landforms
  (see [Data Source and Attribution](#data-source-and-attribution)).
- **Status (2026-12-02):** All eight milestones (M00–M07) are complete: 46 of 47 tasks, with one
  deferred (M06-T04, offline map regions). The release commit `a403de1` passed both CI jobs and
  the developer's final hosted verification (33 of 33 checks). This is an academic release,
  not a commercially supported service; see [Known limitations](#known-limitations).

### Features

Requirement IDs refer to `docs/PROJECT_PLAN.md` §6. The full mapping to specifications and tests
is in [`docs/REQUIREMENTS_TRACEABILITY.md`](docs/REQUIREMENTS_TRACEABILITY.md).

| Area                               | What the application does                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Map discovery (FR-01, FR-02)       | Interactive Leaflet map of every public landmark, with category-coloured markers, keyboard-operable markers and popups, and an accessible "Landmarks on the map" list. Topographic (USGS) by default, with a **Map style** selector for Street (OpenStreetMap) and Satellite / Aerial (USGS); mouse-wheel zoom. |
| Search and filters (FR-03, FR-04)  | Name search and multi-select category filters, kept in the URL so a view can be bookmarked and shared.                                                                                                                                                                                                          |
| Profiles (FR-05)                   | A profile page per landmark: name, category, coordinates, the source's short description and access label, a link to the source page, a location map, and visitor guidance on access and safety.                                                                                                                |
| Geographic discovery (FR-06)       | "Find near map center" and "Near me" proximity search within 5–100 miles, with straight-line distances.                                                                                                                                                                                                         |
| Accounts (FR-07)                   | Email and password registration, sign-in, sign-out, and password reset by email, with server-side sessions in HttpOnly cookies.                                                                                                                                                                                 |
| Favorites (FR-08)                  | Save and remove favorite landmarks; **My Favorites** with map previews.                                                                                                                                                                                                                                         |
| Ratings and reviews (FR-09, FR-10) | One 1–5 star rating and optional review per user per landmark, with editing and deletion by the author; public reviews show only "Community Member".                                                                                                                                                            |
| Trip planning (FR-11, FR-12)       | Multi-stop trips (up to 25 stops): create, rename, reorder, remove, delete, find nearby landmarks for a stop, and share a read-only link that the owner can replace or revoke. Distances are straight-line, not routes.                                                                                         |
| Offline information (FR-13)        | An installable progressive web app. The app shell works offline, and signed-in users can save landmarks and their own trips to the device, each with one static topographic overview image, for reading without a connection.                                                                                   |
| Offline map regions (FR-14)        | **Not delivered.** Deferred by developer decision on 2026-10-30. The overview images are not map downloads, and no map tiles are stored.                                                                                                                                                                        |

### Screenshots

Nine desktop screenshots of the completed application are in
[`screenshots/04-application/`](screenshots/04-application/), described in the
[evidence index](screenshots/README.md#04-completed-application). For example:

| Discover                                                                                                        | Trip                                                                                           |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| ![Discover page with search, category filters, and the map](screenshots/04-application/01-discover-desktop.png) | ![A seven-stop trip with its stop list and map](screenshots/04-application/06-trip-detail.png) |

The signed-in email address is masked in three of the screenshots. Mobile screenshots are not
included. The images in `docs/design/` are the visual-design references used in M07-T03, not
screenshots of the finished application.

## 2. Architecture Summary

One Node.js service serves both the API and the built single-page application from a single
origin (ADR-008), backed by PostgreSQL with PostGIS.

| Layer    | Technology                                                                                                                                                 | Decision                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Frontend | React 19, Vite 6, React Router 7, TypeScript; Leaflet 1.9 for maps; `vite-plugin-pwa` (Workbox) for the service worker; IndexedDB for saved offline copies | ADR-001, ADR-004, ADR-007 |
| Backend  | Node.js 22+, Express 4, TypeScript, Zod validation; Better Auth for authentication; Gmail API for password-reset mail                                      | ADR-002, ADR-006          |
| Data     | PostgreSQL 17 with PostGIS through Prisma 7; a generated `location` geography column for spatial queries                                                   | ADR-003, ADR-010          |
| Import   | A guarded command-line GPX importer with preflight, duplicate detection, stable identities, and source-based classification                                | ADR-005, ADR-015          |
| Testing  | Vitest and React Testing Library, Supertest against a real PostGIS test database, Playwright with axe-core; GitHub Actions CI                              | ADR-009                   |
| Hosting  | Render Free (web service, Blueprint in `render.yaml`) and Neon Free (PostgreSQL), with encrypted off-provider backups                                      | ADR-008                   |

```text
backend/src/   app.ts (middleware, security headers, SPA fallback), auth/, config/, landmarks/,
               favorites/, reviews/, trips/, import/ (GPX importer), mail/, http/, routes/health.ts
backend/prisma/  schema and migrations (applied only with `prisma migrate deploy`, ADR-010)
frontend/src/  routes/ (pages), map/, trips/, reviews/, favorites/, offline/, pwa/, connectivity/,
               auth/, api/ (typed API clients), layout/, components/, styles/
e2e/           Playwright suites (`chromium`; `e2e/sw/` runs in `chromium-sw` with service workers)
coordinates/   the eight original GPX files (never modified)
scripts/       backup and restore (PowerShell) and the Gmail authorization helper
```

### Key design decisions

The fifteen architecture decision records (ADR-001 to ADR-015) in
[`docs/DECISIONS.md`](docs/DECISIONS.md) give each choice with its alternatives and rationale.

**Key design rules** (full rationale in `docs/DECISIONS.md`):

- **Identity only from the session.** Every account-scoped route is mounted through
  `mountProtected`, scopes each query to the signed-in user, and answers `404` for another user's
  data (ADR-012). Cookie-bearing writes need a trusted `Origin`.
- **Disclosure by classification.** Only active landmarks classified `PUBLIC` expose coordinates.
  Retired, `SENSITIVE`, and `UNREVIEWED` landmarks are redacted in discovery, profiles, reviews,
  trips, shared trips, and offline copies (ADR-015).
- **Offline without server-side tokens on the device.** Saved copies are scoped to the account and
  removed or locked on sign-out or account change; no session or reset token is ever stored in
  browser storage (ADR-007).
- **No automatic retries of changes.** An unknown outcome is checked by re-reading, never re-sent.

### UI and UX design

- **Specified first:** each feature specification defines its interface behaviour, loading and
  error states, and accessibility requirements before implementation (for example
  `specs/LANDMARK_DISCOVERY_SPEC.md` §3 and §8, and `specs/TRIP_PLANNING_SPEC.md` §8).
- **Developer-chosen visual direction:** M07-T03 added a visual design review in which the
  developer chose the direction before any implementation. The "Modern Expedition" design
  references are in `docs/design/`. It was delivered in four reviewed increments: a shared design
  foundation (design tokens in `frontend/src/styles/tokens.css`, with a contrast test; the Hidden
  Tennessee branding and icons), the discovery experience, the personal workspace (favorites,
  trips, offline library), and final accessibility and usability polish.
- **Map-first, but never map-only:** on wide screens, Discover places a scrollable results list
  beside a large map; narrow screens stack them. Each map has a list or text alternative (the
  "Landmarks on the map" list, the numbered stop list), and the map style selector keeps its
  choice in the URL.
- **Honest state:** a connectivity banner distinguishes "offline" from "server unreachable";
  online-only actions explain why they are unavailable; nothing is shown as saved until the
  server confirms it.
- **Deliberate omissions:** no in-app install button (installation is left to the browser), and no
  route lines on trip maps, because distances are straight-line rather than travel routes.
- Details: the M07-T03 records in `docs/IMPLEMENTATION_PLAN.md` and the
  [accessibility statement](#accessibility-statement).

### Security considerations

Security requirements are part of the specifications (notably `specs/AUTHENTICATION_FAVORITES_SPEC.md`
§9), were reviewed in M07-T02, and are tracked in the
[release checklist](docs/RELEASE_CHECKLIST.md#security-review-findings-and-dispositions-m07-t02-2026-11-27).

- **Authentication:** server-side sessions in `HttpOnly`, `Secure` cookies (Better Auth;
  ADR-006). Session tokens are removed from response bodies (finding SEC-1), and passwords and
  reset tokens are never kept in browser storage.
- **Authorization:** identity comes only from the session; every account query is scoped to its
  owner, and another user's data answers `404` (ADR-012). Cookie-bearing writes need a trusted
  `Origin`.
- **Abuse limits:** database-backed rate limits on sign-in, registration, and password reset,
  keyed by the client address Cloudflare reports (verified with spoofing attempts, 2026-11-29),
  plus per-user limits on favorites, reviews, and trips.
- **Data disclosure:** location data is released only for landmarks classified `PUBLIC`
  (ADR-015). Share links are random tokens stored only as hashes, and they can be revoked.
- **Headers and secrets:** `nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, and a
  `strict-origin` referrer policy. Secrets exist only in the hosting environment, and backups are
  encrypted (`DEPLOYMENT.md`).
- **Accepted risks:** HSTS is absent on the hosted origin, and two development-tool dependency
  findings are accepted with rationale (see [Known limitations](#known-limitations)).

### API overview

Application routes are under `/api/v1`; authentication is Better Auth's own `/api/auth/*`, and
the readiness check is `/health`. Responses are JSON; application errors use one envelope
(`{ "error": { "code", "message" } }`). Account routes need the session cookie and send
`Cache-Control: private, no-store`.

| Area      | Routes                                                                                                                            | Access           |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Health    | `GET /health` (`200` when the database is reachable, otherwise `503`)                                                             | Public           |
| Landmarks | `GET /landmarks` (`q`, `categories`, `bbox` or `near` + `radius`, `page`, `limit` ≤ 200), `GET /landmarks/:id`, `GET /categories` | Public           |
| Auth      | `/api/auth/*` (Better Auth, not under `/api/v1`): sign-up, sign-in, sign-out, session, password reset                             | Public / session |
| Favorites | `GET`, `PUT`, `DELETE /favorites[/:landmarkId]`                                                                                   | Signed in        |
| Reviews   | `GET /landmarks/:landmarkId/reviews` (public); `POST`, `GET`, `PATCH`, `DELETE /reviews[/:reviewId]`                              | Mixed            |
| Trips     | `/trips`, `/trips/:tripId`, stops, stop order, and share routes                                                                   | Owner            |
| Shared    | `GET /shared/trips/:shareToken`                                                                                                   | Public           |

The landmark query rules and response shapes are specified in `specs/LANDMARK_DISCOVERY_SPEC.md`
§7; the other areas are detailed in [`docs/TECHNICAL_REFERENCE.md`](docs/TECHNICAL_REFERENCE.md).

## 3. AI Models and Tools Used

Three AI tools contributed across two phases. **The developer kept final engineering authority
throughout:** every plan, specification, decision, scope change, commit, and release step needed
the developer's explicit approval. The dates come from the
[AI interaction archives](screenshots/README.md).

| Phase                                               | Tool                                      | Role                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Planning and engineering preparation             | **ChatGPT** and **Google Gemini**         | Initial project planning, specification development, agent skill files, and the engineering foundation before implementation. The developer judges their contributions as roughly equal (about 50/50); this is a personal assessment, not a measurement. |
| 1. Planning and engineering preparation             | **Claude Code**                           | Architecture consultation from 2026-10-28: at the developer's request it evaluated frontend, backend, and database options and recorded the approved choices as ADRs in `docs/DECISIONS.md`, starting with ADR-001.                                      |
| Early implementation (2026-10-29 to 2026-11-02)     | **Google Gemini**                         | Besides critiquing specification drafts, Gemini reviewed the developer's prompts for Claude Code during early implementation, through M02-T02 (tasks M00-T03 to M02-T01 are named in its prompts). The Gemini archive ends on 2026-11-02.                |
| 2. Implementation through release and documentation | **ChatGPT**                               | Planning partner, prompt-development assistant, and critical reviewer of plans and results.                                                                                                                                                              |
| 2. Implementation through release and documentation | **Claude Code** (Anthropic Claude models) | Implementation agent and the **only tool that edited the repository**: code, tests, local verification, documentation, and commits once the developer authorized them.                                                                                   |

**Model selection within Claude Code** (resource-aware choice based on practical experience and
the developer's own research, not formal benchmarking):

1. **Sonnet** was used first, because it was the default model.
2. **Fable** was tried because it was presented as the most capable model. In practice it used up
   the available tokens fastest.
3. The developer's research suggested that **Opus** suits routine coding work, with Fable as an
   alternative for particularly difficult problems. Opus became the primary implementation model.

**What the repository records show:** commits prepared by Claude Code carry a co-author line
naming the model. That line names **Claude Fable 5.1** on the five commits of 2026-11-17 and
2026-11-18, and **Claude Opus 5.5** on every commit from 2026-11-18 onward. The first commit
(2026-11-07) has no co-author line, so the Sonnet period is not recorded in the repository.
ChatGPT and Gemini are named by family only, because the exported conversations do not record
their model versions.

How the tools were coordinated, and what worked and what did not, is analysed in
[section 4](#4-ai-engineering-analysis). The factual record is
[`docs/AI_ASSISTED_DEVELOPMENT.md`](docs/AI_ASSISTED_DEVELOPMENT.md).

## 4. AI Engineering Analysis

Facts below come from dated repository records, chiefly the task records in
[`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) and the summary in
[`docs/AI_ASSISTED_DEVELOPMENT.md`](docs/AI_ASSISTED_DEVELOPMENT.md). Statements marked
_(developer observation)_ are the developer's own experience, not measurements. The prompts
themselves can be read in the [AI interaction archives](screenshots/README.md): 771 ChatGPT, 40
Gemini, and 475 Claude Code prompts, provided as searchable transcripts rather than screenshots.

### 4.1 How the AI was engineered

| Practice                             | How it was applied                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Context engineering**              | Each conversation supplied the immediate task context, and persistent repository files supplemented it with durable engineering context that carried over between sessions: [`CLAUDE.md`](CLAUDE.md) (workflow rules and instruction precedence), four [skills](.claude/skills/), seven approved [specifications](specs/README.md), fifteen ADRs, and the implementation plan, whose "Current Task" section and dated records recorded the project's state for each new session. Context-window management is described below the table. |
| **Specification-driven engineering** | Requirements were approved before code: every task names its specification and acceptance criteria, and a conflict between documents must be quoted and escalated rather than silently resolved. When a specification proved wrong, it was amended with approval and an amendment record, not bent to fit the code (for example, the ADR-015 classification amendments).                                                                                                                                                                 |
| **Loop engineering**                 | Each task ran as plan → approval → small implementation increment → verification → dated record → stop. Larger work was split further (M07-T03 used four reviewed increments). The outer loops were remote CI on every push and the developer's checks on the hosted application (33 of 33 on the release commit).                                                                                                                                                                                                                       |
| **Prompt engineering**               | Prompts for Claude Code were developed with ChatGPT's help (and, through M02-T02, also reviewed with Gemini) and stated the task, authorized scope, explicit prohibitions, the evidence required, and the point to stop. Decisions were enumerated with IDs (for example, Z1–Z10 for deployment, D1–D3 for this README) so each could be approved or changed individually.                                                                                                                                                               |
| **Model selection and resources**    | Within Claude Code, Opus replaced Fable as the primary model because Fable used the token allowance fastest (developer observation; section 3). Capability was traded against a fixed budget, with no formal benchmarking.                                                                                                                                                                                                                                                                                                               |
| **Multi-tool orchestration**         | Roles were separated: ChatGPT and Gemini shaped the plan and specifications, Claude Code advised on the architecture, and Gemini also reviewed prompts through M02-T02; in Phase 2, ChatGPT reviewed plans and results and helped write prompts, while Claude Code was the only tool allowed to change the repository. Separating the author from the reviewer meant Claude Code's reports were read critically before approval.                                                                                                         |
| **Human oversight**                  | The developer approved every plan, decision, commit, and push; ran all production, credential, and hosted steps personally; and made the scope, usability, and visual-design calls (examples in 4.4).                                                                                                                                                                                                                                                                                                                                    |

**Context-window management** _(developer observation; not independently verified by
repository evidence)_: "Throughout implementation, I monitored Claude Code's context-window
usage. When usage approached approximately 80–85%, I generally initiated a fresh session after
completing the current authorized increment. Structured handoffs communicated the current project
status, accepted decisions, verification results, outstanding issues and the next approval
boundary. This helped maintain continuity without relying on increasingly long conversations."

### 4.2 What AI did well

- **Breadth of engineering.** It turned seven specifications into a working, deployed application
  backed by 4,964 automated test runs (unit, PostGIS integration, Playwright with axe-core) and a
  traceability matrix. It also found real security gaps, such as session tokens in response bodies
  (SEC-1) and missing security headers (SEC-2), fixed in M07-T02.
- **Root-cause diagnosis from evidence.** When the restore rehearsal failed, it traced 84
  `pg_attver` errors to a PostgreSQL 17.12 security fix and a 17.5 restore target, reproduced the
  failure, and verified the fix with synthetic data (case A in 4.3). Given the CI logs, it
  located the tile-zoom test defect within one cycle (case C).
- **Disciplined records.** Each task recorded what ran, what failed, and what remained unverified,
  so failed runs, corrections, and its own process errors were preserved rather than overwritten.

### 4.3 Where AI struggled or failed: selected case studies

| Case                                                        | What happened                                                                                                                                                                                                                                                                   | How it was caught and corrected                                                                                                                                                                                                                   | Lesson                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **A. Backup that could not be restored** (2026-11-28)       | The backup script used a local `pg_dump` 17.5 against Neon's PostgreSQL 17.12. The resulting backup failed to restore into 17.5. During the investigation, Claude Code also made an unapproved 647 MB image download, which it disclosed.                                       | The mandatory restore rehearsal, run by the developer during deployment preparation, failed. The fix restored into a pinned 17.12 image; version guards now refuse an older `pg_dump` or restore target. The real backup's rehearsal then passed. | A rehearsal gate turns a silent data-loss risk into a caught defect. Version assumptions need explicit guards. |
| **B. Client address behind a proxy** (2026-11-28 to 29)     | Rate limiting keyed by `CF-Connecting-IP` passed every local test, but the first hosted check did not show the expected per-client record.                                                                                                                                      | The setting was reverted rather than assumed correct. A controlled retest from two independent networks, with spoofed headers, passed on 2026-11-29, and only then was it kept.                                                                   | Local tests cannot prove behaviour that depends on infrastructure. Keep a security setting only on evidence.   |
| **C. A test that measured the wrong thing** (2026-11-30)    | A new map test compared tile-URL zooms. Above zoom 16, the USGS layers reuse zoom-16 tiles while Street has real zoom-17 tiles, so CI's Linux runner failed it. The first, log-less diagnosis inferred font differences: it fixed two real layout defects, but CI failed again. | The developer downloaded the CI logs, which showed the true failing assertion. The test now measures the map's actual zoom and was checked with negative controls (forced zoom 18).                                                               | A plausible inference is not a diagnosis; get the failing evidence. Tests need their own verification.         |
| **D. Concurrent test runs on one database** (2026-11-30)    | Claude Code treated an early "completed" notice from a background job as final and started another gate run, so two suites reset the shared `landmarks_test` database under each other, producing foreign-key and 503 failures.                                                 | The results were recorded as invalid rather than explained away; the stray process was stopped and every gate rerun once, sequentially, in the foreground.                                                                                        | Test isolation also covers how tests are run. Discard invalid evidence; never reinterpret it.                  |
| **E. A safe default that emptied the product** (2026-11-27) | The AI-assisted specifications required individual review before any landmark was disclosed. With every landmark `UNREVIEWED`, the application would show no markers, profiles, favorites, reviews, or trips.                                                                   | The developer, preparing the visual review, applied knowledge of the source's reuse invitation. The policy became source-based (ADR-015), and the redaction architecture and its tests were kept.                                                 | Conservative AI defaults must be checked against the product's purpose and real data.                          |

Smaller mistakes are listed in
[`docs/AI_ASSISTED_DEVELOPMENT.md`](docs/AI_ASSISTED_DEVELOPMENT.md#where-ai-output-was-wrong-and-how-it-was-caught),
including release documents that wrongly called already-verified hosted results "unverified".

### 4.4 Tradeoffs and challenges

- **Rigor against proportion.** The largest challenge was overengineering: AI repeatedly proposed
  further safeguards and verification that were technically reasonable but not always
  proportionate (developer observation). The records show the scale (an implementation plan of
  over 12,000 lines; multi-increment hardening of offline sign-out and storage), and also the
  developer's response: on 2026-11-28 a **scope freeze** ended further hardening cycles and limited
  new tasks to material security, data-loss, core-functional, or assignment risks. HSTS, absent on
  the hosted origin, was then accepted as a documented limitation rather than investigated further.
- **Pace against completeness.** Small, approved increments made a project of this size
  manageable, but the planning, approval, and review overhead sometimes made progress slower than
  necessary (developer observation).
- **Capability against budget.** The most capable model was not the most economical one, so Opus
  became the default implementation model (section 3).
- **Cost against features.** A paid hosting plan was replaced by a $0 Render and Neon architecture;
  recovery was guaranteed by encrypted off-provider backups and restore rehearsals instead.
- **What only the developer could decide:**
  - deferring offline map downloads (FR-14) after a feasibility study;
  - removing the in-app install button;
  - choosing the visual direction (M07-T03), and approving Topographic as the default map after
    reviewing the hosted application;
  - rejecting an email provider whose onboarding required a physical address in every email;
  - the scope freeze.

### 4.5 Prompting strategies

**What worked**

- **Bounded tasks with explicit prohibitions.** Prompts named what was authorized and what was not
  ("do not commit or push", "feature development remains frozen", "preserve `LandmarkSearch.tsx`
  unchanged"). Git history confirms the last of these: no commit has touched that file since
  2026-11-17.
- **Plan first, then stop.** Asking for a plan with files, acceptance criteria, and verification,
  and approving it before implementation, caught scope and design problems while they were cheap
  to fix.
- **Specifying the evidence required.** Prompts asked for each remote CI job to be verified
  individually, for historical results to be kept separate from checks not repeated, and for no
  claim beyond the evidence (for example, that a HEAD response does not show compression). The
  reports could therefore be checked line by line.
- **Supplying authoritative facts.** Giving the assignment text, the CI log files, or the hosted
  results directly replaced inference with evidence.

**What did not work**

- **Asking the AI for facts it could not observe.** It could not read authenticated CI logs or the
  Render dashboard. Its inferences were plausible but incomplete (case C), and it could not
  establish from the documentation whether a Blueprint sync would deploy. The developer checked the
  dashboard and made one manual deploy.
- **Quality goals without a proportionality limit.** Open-ended aims such as completeness or
  hardening invited ever-larger verification cycles until explicit scope criteria were set
  (developer observation; 4.4).
- **Constraints without real-world context.** A cautious rule written without knowledge of the
  data (case E) was internally consistent and still wrong for the product.

## 5. Engineering Reflection

_Written from my own experience as the developer, in the first person._

### How I would have approached the project without AI

Without AI, I would have pursued the same project but with a significantly smaller scope. I likely
would have omitted or simplified features such as keyboard navigation, public trip sharing,
multiple map layers, and offline functionality. I would have relied on traditional research
methods, including Google searches and technical documentation, when working with unfamiliar
technologies.

Given the time constraints of the semester, I probably would have prioritized implementation and
left most documentation until the end of development. Although I believe I could have completed a
functional version of the application independently, it would have had considerably fewer
features, less visual polish, and substantially less comprehensive testing. These would have been
practical compromises to complete the project within the available time, rather than ideal
engineering practices.

### What AI helped me do more effectively

AI helped me approach the project more comprehensively across the entire software development
lifecycle. During planning and requirements development, it helped identify edge cases, technical
constraints, and considerations that I might not have recognized independently.

AI also helped me incorporate more rigorous engineering practices, particularly in testing,
documentation, security, and accessibility. It made unfamiliar technologies more approachable and
assisted with investigating complex technical problems.

Beyond implementation, AI was valuable as a project management and engineering collaborator.
Breaking the project into milestones, tasks, and small increments with explicit approval and
verification steps made a project of this complexity much more manageable. Ultimately, AI helped
me produce not only a more feature-rich application but also a more thoroughly engineered product.

### What AI made more difficult or worse

One of the biggest challenges of AI-assisted development was overengineering. AI frequently
proposed additional safeguards, edge cases, and increasingly complex solutions that, while
technically reasonable, were not always proportionate to the project's scope or practical needs.

The development pace was also frustrating at times. Although AI accelerated individual
implementation tasks, extensive planning, approval, testing, and review cycles sometimes made
overall progress slower than necessary. The pursuit of technical completeness occasionally came at
the expense of efficiency.

These challenges highlighted the importance of maintaining control over project scope,
recognizing diminishing returns, and balancing engineering rigor with practical constraints. AI can
recommend technically sound solutions, but determining whether those solutions are worth the time
and resources remains a human responsibility.

### What I learned about engineering software with AI

One of the most important lessons I learned was the value of providing AI with clear
specifications, constraints, and relevant context. The quality of AI-generated solutions depends
heavily on how effectively the developer communicates requirements and establishes expectations.

I also learned the importance of critically evaluating AI-generated solutions rather than accepting
them automatically. AI can produce convincing explanations and seemingly successful
implementations, but developers must still verify results, challenge recommendations, and
determine whether proposed solutions are appropriate.

Finally, this project demonstrated how AI can shift the developer's role from primarily writing code
toward directing implementation, evaluating solutions, and making engineering decisions. Rather than
eliminating the need for software engineering knowledge, AI changes how that knowledge is applied.
Human judgment and technical understanding remain essential throughout the development process.

## 6. Supporting Documentation and Context Files

### Files used to guide the AI

| File                                                                                                         | Purpose                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                                                                                     | The rules Claude Code works under: plan first, wait for approval, one small task at a time, verify honestly, stop; instruction precedence and conflict escalation |
| [`.claude/skills/`](.claude/skills/)                                                                         | Four reusable engineering procedures: spec-driven development, testing and verification, full-stack TypeScript, and PostgreSQL/Prisma                             |
| [`specs/`](specs/README.md)                                                                                  | Seven approved feature specifications that define what must be built; the agent must read the relevant one before planning                                        |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                                                                     | Architecture decisions the agent must follow and may not override silently                                                                                        |
| [`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md), [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | Scope and requirements; the task list with acceptance criteria and the dated record of every task                                                                 |

The assignment's example files map to existing documents rather than duplicates (developer
decision, M07-T07):

- **`architecture.md` (architecture and technical decisions):** the
  [Architecture Summary](#2-architecture-summary) and [`docs/DECISIONS.md`](docs/DECISIONS.md)
  (ADR-001 to ADR-015).
- **`security.md` (security considerations and requirements):** the
  [Security considerations](#security-considerations) summary, the security requirements in
  `specs/AUTHENTICATION_FAVORITES_SPEC.md` §9, and the M07-T02 findings in
  [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md#security-review-findings-and-dispositions-m07-t02-2026-11-27).
- **`CLAUDE.md`:** [`CLAUDE.md`](CLAUDE.md) itself, with the skills listed above.

**Context given to ChatGPT and Gemini**, as far as the [archives](screenshots/README.md) show:
ChatGPT's responses refer to specification drafts and candidates, `CLAUDE.md`, packages of the four
skill files under review, and a project roadmap document in its workspace, and 124 ChatGPT
messages had attachments whose contents were not exported. Gemini received specification drafts
and prompts as pasted text, and 17 of its prompts note an attached file. The attachments are not
included, so this list is not complete.

### AI interaction and application evidence

[`screenshots/README.md`](screenshots/README.md) indexes the evidence: two ChatGPT and one Gemini
conversation archive (prompts and responses), twelve Claude Code session archives (prompts only),
and nine application screenshots. It also records the evidence's limitations and every privacy
redaction, including those made in M07-T07.

### SDLC coverage

| SDLC area                   | Where it is documented                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Project planning         | [`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md): purpose, goals, scope (§5), assumptions and constraints (§8), success criteria, risks, governance. [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md): 8 milestones and 47 tasks, including the M00-T06 offline-maps feasibility study                                          |
| 2. Requirements engineering | `PROJECT_PLAN.md` §6–§7 (FR-01–FR-14 and non-functional requirements); seven [specifications](specs/README.md) with acceptance criteria; [personas and user stories](docs/PERSONAS_AND_USER_STORIES.md), which separates the original planning material from the M07-T07 consolidation; [traceability](docs/REQUIREMENTS_TRACEABILITY.md) |
| 3. System and UI design     | [Architecture summary](#2-architecture-summary); [`docs/DECISIONS.md`](docs/DECISIONS.md); API and data contracts in the specifications; [UI and UX design](#ui-and-ux-design) and the M07-T03 design records                                                                                                                             |
| 4. Implementation           | The [implementation history](#implementation-history) below; one dated record per task and increment in `docs/IMPLEMENTATION_PLAN.md`, including failures, corrections, and rejected approaches; the prompts that drove each iteration in the [AI interaction archives](screenshots/README.md)                                            |
| 5. Testing                  | ADR-009 and `specs/DEPLOYMENT_TESTING_RELEASE_SPEC.md` (strategy); the [test suites](#testing); the manual keyboard checklist [`docs/M02-T08_MANUAL_KEYBOARD_CHECKLIST.md`](docs/M02-T08_MANUAL_KEYBOARD_CHECKLIST.md); hosted verification in [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md)                                   |
| 6. Documentation            | This README, [`docs/TECHNICAL_REFERENCE.md`](docs/TECHNICAL_REFERENCE.md), [`DEPLOYMENT.md`](DEPLOYMENT.md), and the documents listed below                                                                                                                                                                                               |

### Implementation history

Built in milestones, each planned, approved, implemented in small increments, verified, and
recorded. The repository's first commit (2026-11-07) already contains Milestones M00 to M02.

| Date             | Commits                                    | Milestone or change                                                                               |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 2026-11-07       | `6ba9ff9`                                  | M00–M02: foundation, GPX data import, landmark discovery                                          |
| 2026-11-17 to 20 | `8454eef` … `852e04f`                      | M03: authentication backend and interface, authorization, favorites; CI fixes                     |
| 2026-11-21 to 23 | `e857203`, `6006978`, `414a3a5`            | M04: ratings and reviews                                                                          |
| 2026-11-24 to 25 | `0d2e535`, `89ad0ef`                       | M05: trip planning and sharing; correction of a browser-test CI failure                           |
| 2026-11-27       | `b08acab`                                  | M06: offline access and progressive web app                                                       |
| 2026-11-28       | `240417e`, `ffe4a97`, `2415507`, `26a2671` | M07: release readiness, $0 deployment, Gmail reset email, backup and restore safeguards           |
| 2026-11-29 to 30 | `ac465b2` … `a403de1`                      | Approved map enhancements and overview images; two CI failures diagnosed and fixed; final release |

### Documentation index

| Document                                                                 | Contents                                                                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| [`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md)                           | Vision, users, scope, functional requirements FR-01–FR-14, and non-functional requirements        |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)             | Milestones, tasks, acceptance criteria, and the dated verification record of every task           |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                                 | Architecture decision records ADR-001–ADR-015 and their amendments                                |
| [`specs/README.md`](specs/README.md)                                     | Index of the seven approved feature specifications                                                |
| [`docs/REQUIREMENTS_TRACEABILITY.md`](docs/REQUIREMENTS_TRACEABILITY.md) | Requirements mapped to specifications, decisions, tests, and verification status                  |
| [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md)                 | Release criteria, accepted limitations, and security findings                                     |
| [`docs/AI_ASSISTED_DEVELOPMENT.md`](docs/AI_ASSISTED_DEVELOPMENT.md)     | How AI assistance was used, controlled, and verified                                              |
| [`DEPLOYMENT.md`](DEPLOYMENT.md)                                         | Hosting, configuration, backups, restore, and operations                                          |
| [`CLAUDE.md`](CLAUDE.md) and [`.claude/skills/`](.claude/skills/)        | The instructions and engineering procedures given to the AI assistant                             |
| [`docs/PERSONAS_AND_USER_STORIES.md`](docs/PERSONAS_AND_USER_STORIES.md) | User groups and stories from planning, plus the M07-T07 consolidation, traced to requirements     |
| [`docs/TECHNICAL_REFERENCE.md`](docs/TECHNICAL_REFERENCE.md)             | Detailed API and feature reference (authentication, favorites, reviews, trips, offline support)   |
| [`screenshots/README.md`](screenshots/README.md)                         | Index of the AI interaction archives and application screenshots, with limitations and redactions |

## Appendix: Developer Guide

### Development Setup

Requires Node.js >= 22 and Docker (for the local PostgreSQL/PostGIS database).

```bash
npm install
cp backend/.env.example backend/.env
docker compose up -d
npm run dev
```

This starts the Express backend on port 3000 and the Vite dev server (with hot reload) on its
default port, proxying `/api/*` and `/health` to the backend. Visit the URL Vite prints.

Other root-level commands:

```bash
npm run build       # builds backend then frontend
npm run typecheck   # type-checks both workspaces
npm run lint        # lints both workspaces
npm run format      # formats the repository with Prettier
```

`docker compose up -d` creates two local databases on the same Postgres/PostGIS instance:
`landmarks_dev` for development and `landmarks_test` for the automated integration tests.

To load landmarks locally, apply the migrations and run the guarded GPX importer
(`npm run import:gpx --workspace backend`) against `landmarks_dev`. Its preflight, duplicate
checks, and safeguards are described in `specs/LANDMARK_DATA_IMPORT_SPEC.md` and `DEPLOYMENT.md`
§7.

### Testing

| Suite                         | Command                                                                 | Result on the release commit (local, 2026-11-30) |
| ----------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| Formatting, lint, types       | `npm run format:check`, `npm run lint`, `npm run typecheck`             | Passed                                           |
| Backend unit                  | `npm run test:unit --workspace backend`                                 | 587 / 587                                        |
| Backend integration (PostGIS) | `npm run test:integration --workspace backend`                          | 873 / 873                                        |
| Frontend unit and component   | `npm run test:unit --workspace frontend`                                | 3,238 / 3,238                                    |
| Browser (Playwright, axe)     | `npm run build`, then `npm run test:e2e` (`chromium` and `chromium-sw`) | 266 / 266                                        |

- The integration and browser suites run only against the local `landmarks_test` database
  (`DATABASE_URL_TEST`), which the integration suite resets. **Run them one after the other,
  never at the same time.** Playwright serves the built `frontend/dist`, so rebuild first.
- GitHub Actions (`.github/workflows/ci.yml`) runs two jobs on every push to `main`: `quality`
  (format, lint, types, migrations on a PostGIS service, build, unit, integration, and the
  Playwright suite) and `regression` (a clean build and the Playwright suite again). Both passed on
  `a403de1`. The dependency audit step is informational, not a gate.
- Known intermittent tests are listed under [Known limitations](#known-limitations).

### Deployment

The hosted application runs on **Render Free** (web service defined by `render.yaml`) with
**Neon Free** PostgreSQL. Deployment is manual, after CI passes, using **Manual Deploy → Deploy
latest commit** (`autoDeployTrigger: off`). Every schema change follows backup → migrate →
deploy. [`DEPLOYMENT.md`](DEPLOYMENT.md) is the operating guide: accounts, environment variables,
the guarded production import, encrypted backups and the restore rehearsal, client-address and
rate-limit configuration, password-reset email, response headers, map tiles, free-tier limits, and
the release gates. Production secrets live only in the hosting environment, never in the
repository.

### Installing the app

The app can be installed as a progressive web app, but it shows no install button of its own
(Specification 6 OFF-INST-4). Use the browser's own feature:

- **Chrome or Edge (desktop and Android):** the install icon in the address bar, or the browser
  menu's "Install app" / "Add to Home screen" entry, where the browser offers it.
- **iPhone and iPad (Safari):** Share → **Add to Home Screen**.

Installation is optional, depends on the browser and device, and **does not download landmarks,
trips, maps, or account data**. To read landmarks or trips offline, sign in and choose **Save for
offline** on each one. Only the iPhone Safari installation has been verified (see below).

### Compatibility

Only what was actually tested is marked as verified.

| Environment                                    | Status                            | Evidence                                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium (desktop), Windows and Ubuntu CI      | **Verified (automated)**          | Full Playwright suite: 266 tests, including service-worker, offline, accessibility (axe-core), and layout checks at 320–1440 px                                                                   |
| iPhone, Safari, installed from the home screen | **Verified (manual, 2026-11-30)** | Developer-run on the hosted app: installation, sign-in, saved landmark and trip copies, airplane-mode access, offline sign-out, reconnection (8 of 8)                                             |
| Hosted application, remaining checks           | **Verified (manual, 2026-11-30)** | Developer-run: the four maps, overview images, registration, sharing, configuration and logs, and the application update (25 of 25); the browser and device used for each check were not recorded |
| Firefox, desktop Safari, Android, Edge         | **Not verified**                  | No tests run                                                                                                                                                                                      |
| Screen readers (NVDA, VoiceOver)               | **Not verified**                  | No manual assistive-technology session was performed                                                                                                                                              |
| Slow devices                                   | **Partially measured**            | Chromium with 4× CPU throttling only; two performance budgets exceeded (see limitations)                                                                                                          |

### Accessibility statement

The project targets **WCAG 2.2 Level AA** (`docs/PROJECT_PLAN.md` §7.2). **It does not claim full
WCAG conformance.**

- **Automated evidence (Chromium):** axe-core scans of the main pages and states in Playwright
  (`e2e/accessibility.spec.ts` and the feature suites), which fail on any serious or critical
  violation and exclude no rules or elements; keyboard workflow and focus-management tests;
  layout checks at narrow and wide widths.
- **Manual evidence:** a physical-keyboard pass of the discovery workflow (M02-T08, 2026-11-07);
  a manual colour-contrast review of the map-style selector's legend (2026-11-30), which axe
  reports as "incomplete" because it cannot resolve the background over map tiles.
- **Approved exception:** WCAG 2.2 SC 2.5.8 (target size) is met through the "Equivalent"
  exception for crowded **Discover map markers only**. Each marker has an equivalent, full-size
  link in the "Landmarks on the map" list (approved 2026-11-28; `docs/RELEASE_CHECKLIST.md`).
- **Alternatives to the map:** the discovery map has an accessible list of the landmarks shown,
  trip maps mirror the numbered stop list, and markers and popups work from the keyboard.
- **Outstanding:** no screen-reader verification (NVDA, VoiceOver) has been performed, including
  the connectivity banner's announcements; browser coverage is Chromium plus manual iPhone checks.

### Known limitations

- **Not delivered:** offline map regions (FR-14, deferred). Saved copies have one static overview
  image each, not an interactive or downloadable map.
- **HSTS:** the server sends `Strict-Transport-Security` in production, but the header is absent
  on the hosted origin (observed 2026-11-28 and 2026-11-30; cause not investigated). Accepted as a
  release limitation.
- **Coverage:** browser and device coverage and screen-reader verification as listed under
  [Compatibility](#compatibility).
- **Dependency audit:** two findings are accepted with rationale for academic completion, both
  outside the request path: `effect` (high) through the Prisma command-line tools, and
  `glob`/`minimatch` (moderate) through the PWA build tooling. Each fix requires a downgrade that
  was not approved (`docs/RELEASE_CHECKLIST.md`, SEC-3).
- **Overview images:** extremely close but distinct trip stops may draw overlapping markers;
  stops beyond the zoom-9 frame are not drawn (the stop list stays authoritative); an older image
  keeps its framing until the copy is refreshed; if USGS is unavailable the copy is saved without
  an image.
- **Intermittent tests:** a few tests have each failed once under load and then passed in
  isolation and in later full runs (`ForgotPasswordPage`, `TripDetailPage.map`,
  `DiscoveryPage.realHooks`, and the `reviews.spec.ts` lifecycle). They are not considered resolved.
- **Hosting:** Render Free spins down when idle (about a minute to start) and has monthly quotas;
  rate-limit counters for favorites, reviews, and trips are kept per server process.
- **Performance:** under 4× CPU throttling the first marker render (about 590 ms) and start-up
  tasks (315–402 ms) exceed their budgets; physical-device performance was not measured.
- **Offline copies:** they can be outdated while disconnected, the browser (notably iOS Safari) may
  evict them, physical erasure from the device is not guaranteed, and an interrupted sign-out can
  leave the server session valid (Specification 6 OFF-FAIL-6).
- **Data:** published coordinates do not establish legal access, and some locations are
  approximate; the source states no explicit redistribution licence. Distances are straight-line.
- **Map tiles:** USGS has no availability guarantee; the OpenStreetMap Street layer is subject to
  its tile usage policy.
- **Accounts:** account deletion is not offered, and reviews are published without moderation.

### Data Source and Attribution

The landmark locations come from **[Tennessee Landforms](https://tnlandforms.us/landforms/)**,
compiled by **Tom Dunigan**. The eight GPX files in `coordinates/` are that site's published
category downloads (arches, balds, waterfalls, lakes, other, peaks, rocks, sinkholes); each file's
own metadata names the source.

- **Reuse.** The source intentionally publishes these coordinates as downloadable GPX, CSV, and
  GeoJSON files and invites users to harvest the latitude/longitude values for their own purposes.
  It states **no explicit licence** for redistribution and no attribution terms; its pages carry
  a copyright notice in Tom Dunigan's name. This project uses only the waypoint data (coordinates,
  names, categories, counties, and short land-manager or access labels), credits and links the
  source in the application, and does **not** copy the site's photographs, descriptive prose,
  tables, or page content. This is an engineering reading of the site, not legal advice.
- **Classification (ADR-015).** Landmarks from an explicitly approved source are `PUBLIC` unless
  a specific restriction is known; landmarks from new or unapproved sources stay `UNREVIEWED`; a
  `SENSITIVE` classification always takes precedence and is never overwritten by an import.
  Tennessee Landforms is the approved source (`backend/src/import/approved-sources.ts`).
- **Visitor guidance.** Published coordinates do not establish legal public access. Many
  landforms are on private land (the source labels them `private`): get the landowner's
  permission first. Coordinates may be approximate (the source marks uncertain locations with
  `?`), and some locations are off-trail and difficult or unsafe to reach. Every
  coordinate-bearing view in the application says so.
- **Offline copies.** Explicitly saved landmark copies keep their coordinates on the device
  under the existing retention rules and may be outdated while the device is disconnected,
  until the next explicit online refresh.
- **Map data.** Topographic and Satellite / Aerial tiles come from the USGS National Map
  (public domain); the Street layer is © OpenStreetMap contributors. Each map shows its
  provider's attribution, and the offline overview images carry the USGS credit.

### Technical reference

The detailed reference sections were moved verbatim to
[`docs/TECHNICAL_REFERENCE.md`](docs/TECHNICAL_REFERENCE.md) on 2026-11-30:

- [Backend Authentication Setup](docs/TECHNICAL_REFERENCE.md#backend-authentication-setup)
- [Favorites API](docs/TECHNICAL_REFERENCE.md#favorites-api) and
  [Favorites UI and E2E Fixtures](docs/TECHNICAL_REFERENCE.md#favorites-ui-and-e2e-fixtures)
- [Reviews API](docs/TECHNICAL_REFERENCE.md#reviews-api) and
  [Reviews interface](docs/TECHNICAL_REFERENCE.md#reviews-interface)
- [Trips API](docs/TECHNICAL_REFERENCE.md#trips-api) and
  [Trip planning interface](docs/TECHNICAL_REFERENCE.md#trip-planning-interface)
- [Offline application support (M06-T02)](docs/TECHNICAL_REFERENCE.md#offline-application-support-m06-t02)
