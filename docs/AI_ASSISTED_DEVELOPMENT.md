# AI-Assisted Development and Verification Record

**Status:** written 2026-11-30 for M07-T06. This is the factual record of how AI assistance was
used and controlled. It is supporting evidence for the AI Engineering Analysis and Engineering
Reflection in the README (M07-T07), not a replacement for them. **Corrected 2026-11-30 (M07-T07
Increment 1, developer-authorized):** the original "Roles" section credited Claude Code alone with
the plans and specifications. The roles below give the developer's account of the three AI tools
across the two phases. **Corrected 2026-12-02 (M07-T07 Increment 3, developer-approved), from the
[AI interaction archives](../screenshots/README.md):** Claude Code also gave architecture
consultation during planning, and Gemini also reviewed prompts during early implementation,
through M02-T02.

## Roles

The project used three AI tools in two phases. The developer kept final engineering authority
throughout.

- **Developer:** set the product vision and requirements; approved every plan, specification,
  architectural decision, scope change, commit, and push; ran every production, credential, and
  hosted-verification step personally; and made the release decisions.
- **Phase 1, planning and engineering preparation: ChatGPT and Google Gemini.** They contributed
  to the initial project planning, the specifications, the agent skill files, and the engineering
  foundation before implementation. The developer judges their contributions as roughly equal
  (about 50/50); this is a personal assessment, not a measurement.
  - **Claude Code** was also used during planning, from 2026-10-28, for architecture
    consultation: at the developer's request it evaluated frontend, backend, and database options
    and recorded the approved choices as ADRs, starting with ADR-001.
  - **Gemini** continued into early implementation: until 2026-11-02 it reviewed the developer's
    prompts for Claude Code, through M02-T02. The Gemini archive ends on that date.
- **Phase 2, implementation through release and documentation: ChatGPT and Claude Code.**
  - **ChatGPT** was the planning partner, prompt-development assistant, and critical reviewer.
  - **Claude Code** (Anthropic Claude models) was the implementation agent and the **only tool
    that edited the repository**. Within the rules below, it drafted task plans, specification
    amendments, and decision records for the developer's approval, and it wrote the code, tests,
    and documentation and ran the local checks.
- **Claude models used:** Sonnet first (the default), then Fable, then Opus as the primary model;
  the developer's reasons are summarized in the README, section 3. The commit co-author lines name
  **Claude Fable 5.1** (five commits, 2026-11-17 and 2026-11-18) and **Claude Opus 5.5** (every
  commit from 2026-11-18). No repository record names the Sonnet version. ChatGPT and Gemini are
  named by family only; their exported conversations do not record model versions.
- Claude Code never received production credentials, never ran commands against the production
  database or hosting account, and never deployed. It worked only with the local databases:
  automated tests used `landmarks_test`, and changes to the development database `landmarks_dev`
  needed explicit, recorded authorization.

## The controlled workflow

[`CLAUDE.md`](../CLAUDE.md) defines a plan-first, one-task-at-a-time workflow with explicit
approval gates:

1. **Understand:** read the planning documents, the approved specification, the applicable
   skills, and the existing code.
2. **Plan:** propose one small task with its files, acceptance criteria, and verification. **Stop
   for approval.** Planning approval does not authorize implementation.
3. **Implement:** only the approved scope, with no unrelated changes or new dependencies.
4. **Verify:** run the tests, linting, and type checks, and report exactly what ran, what passed,
   what failed, and what remains unverified.
5. **Document and stop:** update the implementation plan with the dated record, then wait.

The project's guidance was layered so that each source had a defined authority:

| Source                                    | Role                                                       | Count                                           |
| ----------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------- |
| `docs/PROJECT_PLAN.md`                    | Scope, requirements FR-01–FR-14, and quality goals         | 1                                               |
| `specs/`                                  | What the system must do, with acceptance criteria          | 7 approved specifications, amended only with approval |
| `docs/DECISIONS.md`                       | Why: architecture decisions and their amendments           | 15 ADRs                                          |
| `.claude/skills/`                         | How: reusable engineering procedures                       | 4 (spec-driven development, testing and verification, full-stack TypeScript, PostgreSQL/Prisma) |
| `docs/IMPLEMENTATION_PLAN.md`             | Milestones, tasks, and the dated record of every task      | 8 milestones, 47 tasks                           |

When sources conflicted, Claude Code was required to quote both, explain the impact, recommend a
resolution, and stop. It could not silently edit a specification to match its code.

## How verification was kept honest

- **Only executed results are reported.** Test counts in the records come from runs that actually
  completed. When CI logs could not be read (they need authentication), the record says the cause
  was *inferred* locally, and remote CI was treated as the deciding check.
- **Negative controls.** New tests were shown to fail when the behaviour they guard is broken. For
  example, the 2026-11-30 map-zoom fix was checked by forcing zoom 18 (the old check failed and the
  new one passed), and the selector-layout test failed when the reserved space was removed.
- **Invalid runs are discarded, not reinterpreted.** On 2026-11-30 two gate runs overlapped on the
  shared test database and produced collision failures. They were recorded as invalid, the stray
  process was stopped, and every gate was rerun once, sequentially.
- **Intermittent failures are recorded, not hidden.** Tests that failed once under load are listed
  as known and "not resolved", even after later runs passed.
- **Unverified means unverified.** Firefox, desktop Safari, screen readers, and physical-device
  performance are documented as not verified instead of being assumed from Chromium results.
- **Hosted evidence is attributed.** Results from the hosted app are recorded as developer-run,
  with the kind of evidence stated. For example, a HEAD response is not treated as proof of
  compression.

## Where AI output was wrong, and how it was caught

| Date       | What happened                                                                                                                                                       | How it was caught and corrected                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-27 | A conservative classification design would have hidden every landmark (all `UNREVIEWED`), producing an effectively empty application.                              | The developer, planning a visual review, applied knowledge of the source's reuse invitation. The policy became source-based (ADR-015), with the redaction architecture kept. |
| 2026-11-28 | The backup script ran `pg_dump` 17.5 against PostgreSQL 17.12; the backup failed to restore into 17.5. During the investigation, Claude Code made an unapproved 647 MB image download. | The developer's restore rehearsal failed. The root cause was confirmed, the restore uses a pinned 17.12 image, and version guards were added. The download was disclosed and later removed with approval. |
| 2026-11-28 | Client-address rate limiting (`CF-Connecting-IP`) passed local tests, but the first hosted check did not show the expected per-client record.                      | The setting was reverted. A controlled two-network retest with spoofed headers passed on 2026-11-29, and the setting was kept only then.                   |
| 2026-11-30 | Claude Code took an early "completed" notice from a background job as final and started overlapping gate runs on the shared test database.                         | The collision failures were recorded as invalid, the stray process was stopped, and every gate was rerun sequentially.                                     |
| 2026-11-30 | New tests assumed Windows font widths; Linux CI's wider font exposed a possible badge clipping and a control overlap.                                              | CI failed. Wide-font reproduction found two real defects, fixed by measuring badges in the device's font and reserving layout space.                      |
| 2026-11-30 | A test read map zoom from tile URLs, which differ between layers beyond zoom 16. The first diagnosis, made without the CI logs, attributed the failure to fonts; it fixed real layout defects but not the failing test. | CI failed again. The developer supplied the logs, which identified a test defect, not an application defect. Fixed and checked with negative controls.  |
| 2026-11-30 | The release documents said compression and caching were unverified on the hosted app, although they had been verified on 2026-11-28.                               | The developer corrected the record; the documents now separate historical results from checks not repeated.                                                |
| 2026-11-30 | An end-to-end run served a stale build (old image zoom).                                                                                                            | The failure was traced to the build, not the code. The frontend was rebuilt and the run repeated; rebuilding before browser tests is now the recorded practice. |

## Decisions where developer judgment set the direction

- **FR-14 offline map downloads deferred** (2026-10-30) after a feasibility study: no tile
  provider was confirmed to permit offline downloads in a web app. A narrower, separately approved feature (one
  static public-domain USGS image per saved copy) was added on 2026-11-29.
- **Source-based classification** (ADR-015, 2026-11-27), as described above.
- **No in-app install control** (2026-11-28): installation is left to the browser.
- **$0 hosting** (Render Free and Neon Free) replaced a paid plan (2026-11-28), with encrypted
  off-provider backups and restore rehearsals as the recovery guarantee.
- **Email provider:** Brevo was rejected because its onboarding required a physical address shown
  in emails; the Gmail API was used instead.
- **Evidence before trust:** the client-address header for rate limiting was adopted only after a
  controlled retest from two networks with spoofing attempts (2026-11-29).
- **Scope freeze** (2026-11-28): only release completion and academic deliverables, with
  non-blocking limitations recorded as future work. HSTS was accepted as a limitation on that basis
  (2026-11-30).
- **Final submission instead of a live demonstration** (M07-T07, 2026-11-27).

## Evidence locations

- Task-by-task plans, approvals, results, and corrections: `docs/IMPLEMENTATION_PLAN.md`.
- Decisions and amendments: `docs/DECISIONS.md`.
- Requirement coverage: `docs/REQUIREMENTS_TRACEABILITY.md`.
- Release criteria, accepted limitations, and security findings: `docs/RELEASE_CHECKLIST.md`.
- The prompts themselves (ChatGPT and Gemini with responses; Claude Code prompts only), with their
  limitations and redactions: [`screenshots/README.md`](../screenshots/README.md).
- Commit history: commits at task, milestone, or approved-checkpoint boundaries. Since
  2026-11-17, CI results for pushed commits are recorded in the implementation plan.
