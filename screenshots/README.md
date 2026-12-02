# AI Interaction and Application Evidence

**Status:** organized 2026-12-02 (M07-T07 Increment 3). This folder holds the evidence for the
assignment's `/screenshots` requirement: transcripts of the AI interactions used to plan and build
the project, and screenshots of the completed application. It supports sections 3, 4, and 6 of
the [project README](../README.md).

**Submission approach (developer decision):** the AI interactions are provided as **searchable
text transcripts** extracted from each tool's own records, not as individual screenshots of each
prompt. This differs from the literal wording of the assignment, which asks for screenshots of
all prompts, and is the developer's accepted submission approach. The transcripts are **not
original interface screenshots** and are **not exhaustive** (see [Limitations](#limitations)).

## Evidence index

| Folder                               | Contents                                       | Records                                   | Dates                    |
| ------------------------------------ | ---------------------------------------------- | ----------------------------------------- | ------------------------ |
| [`01-chatgpt/`](01-chatgpt/)         | 2 conversation archives, prompts and responses | 771 user prompts, 764 assistant responses | 2026-10-28 to 2026-11-30 |
| [`02-gemini/`](02-gemini/)           | 1 conversation archive, prompts and responses  | 40 user prompts, 39 responses (1 missing) | 2026-10-29 to 2026-11-02 |
| [`03-claude-code/`](03-claude-code/) | 12 session archives, **user prompts only**     | 475 user prompts                          | 2026-10-28 to 2026-11-30 |
| [`04-application/`](04-application/) | 9 desktop screenshots of the completed app     | 9 PNG images                              | not recorded             |

Counts were verified on 2026-12-02 by counting the message headings in each archive; each Claude
Code and Gemini archive's stated prompt count matches its contents. Archive timestamps are in UTC
(ISO 8601) except Gemini's, which are in Eastern time as exported.

How the three tools were used is described in [README section 3](../README.md#3-ai-models-and-tools-used)
and [`docs/AI_ASSISTED_DEVELOPMENT.md`](../docs/AI_ASSISTED_DEVELOPMENT.md).

## 01. ChatGPT

Source: the developer's ChatGPT account data export. Each archive contains the extracted user
prompts and the visible assistant responses, in order, with timestamps and branch labels.

| Archive                                                                 | Original conversation title | Dates                    | Prompts | Responses | Coverage                                                                                                                                                  |
| ----------------------------------------------------------------------- | --------------------------- | ------------------------ | ------: | --------: | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`chatgpt-001.interactions.md`](01-chatgpt/chatgpt-001.interactions.md) | Prompt Claude standards     | 2026-10-28 to 2026-11-02 |     152 |       152 | Initial planning: engineering standards, the project plan, specification drafts, agent skill files, and early prompts for Claude Code                     |
| [`chatgpt-002.interactions.md`](01-chatgpt/chatgpt-002.interactions.md) | Review Geographic Discovery | 2026-11-02 to 2026-11-30 |     619 |       612 | Implementation through release: review of Claude Code plans and reports, drafting of the next prompt, deployment guidance, and M07 documentation planning |

ChatGPT's responses refer to files the developer uploaded or ChatGPT produced in its workspace,
including specification drafts and candidates, `CLAUDE.md`, packages of the four skill files
under review, and a project roadmap document. The files themselves are not included.

## 02. Gemini

Source: Google Takeout activity records. [`gemini-001.prompts.md`](02-gemini/gemini-001.prompts.md)
contains 40 prompts and the Gemini responses available in the export (one response is marked
"No response present in export").

Gemini critiqued specification drafts and, during early implementation, reviewed the developer's
prompts for Claude Code. Its prompts name tasks from M00-T03 to M02-T01; the last prompt
(2026-11-02) reviews the prompt that accepted M02-T01 and opened M02-T02. Specification drafts
and prompts appear as pasted text; 17 prompts also note "Attached 1 file.", and those files are
not included.

## 03. Claude Code

Source: the original Claude Code session logs. Archives are named
`claude-code-NN-<first prompt date>-<session ID prefix>.prompts.md`, numbered in chronological
order; the session ID prefix links each archive to its original log. **Only the developer's
prompts are included.** Claude Code's responses, tool calls, and automated messages are omitted.
The task names below are those the prompts most often mention; prompts also refer back to earlier
tasks and ahead to later ones.

| #   | Archive                                                                                              | Dates                    | Prompts | Main tasks named in the prompts                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------ | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | [`claude-code-01-2026-10-28-5497deaf`](03-claude-code/claude-code-01-2026-10-28-5497deaf.prompts.md) | 2026-10-28 to 2026-10-30 |      42 | Architecture consultation and ADRs from ADR-001; M00-T03 to M00-T06 (specifications, skills, repository, quality checks, offline-map feasibility) |
| 02  | [`claude-code-02-2026-10-30-bbcfd9c2`](03-claude-code/claude-code-02-2026-10-30-bbcfd9c2.prompts.md) | 2026-10-30 to 2026-11-02 |      25 | M01-T05 landmark API; M02-T02 to M02-T07 map, markers, search, filters, geographic discovery                                                      |
| 03  | [`claude-code-03-2026-11-02-a0b382ff`](03-claude-code/claude-code-03-2026-11-02-a0b382ff.prompts.md) | 2026-11-02 to 2026-11-04 |      13 | M02-T07 geographic discovery; M02-T08 accessible discovery and keyboard map interactions                                                          |
| 04  | [`claude-code-04-2026-11-04-e8e77120`](03-claude-code/claude-code-04-2026-11-04-e8e77120.prompts.md) | 2026-11-04 to 2026-11-09 |      30 | M02-T08; M03-T01 user data model; M03-T02 authentication backend                                                                                  |
| 05  | [`claude-code-05-2026-11-09-26e26356`](03-claude-code/claude-code-05-2026-11-09-26e26356.prompts.md) | 2026-11-09 to 2026-11-18 |      30 | M03-T02 authentication backend; M03-T03 authentication interface                                                                                  |
| 06  | [`claude-code-06-2026-11-18-afedf02e`](03-claude-code/claude-code-06-2026-11-18-afedf02e.prompts.md) | 2026-11-18 to 2026-11-20 |      40 | M03-T03 to M03-T05 authentication interface, authorization, favorites API                                                                         |
| 07  | [`claude-code-07-2026-11-20-5569ccc3`](03-claude-code/claude-code-07-2026-11-20-5569ccc3.prompts.md) | 2026-11-20 to 2026-11-21 |      31 | M03-T05 favorites API; M03-T06 favorites interface                                                                                                |
| 08  | [`claude-code-08-2026-11-21-1f994754`](03-claude-code/claude-code-08-2026-11-21-1f994754.prompts.md) | 2026-11-21               |      20 | M03-T06 favorites interface; M04-T01 reviews model                                                                                                |
| 09  | [`claude-code-09-2026-11-21-d14a20f9`](03-claude-code/claude-code-09-2026-11-21-d14a20f9.prompts.md) | 2026-11-21 to 2026-11-24 |      80 | M04 ratings and reviews; M05-T01 to M05-T05 trip planning and nearby discovery                                                                    |
| 10  | [`claude-code-10-2026-11-24-37a81190`](03-claude-code/claude-code-10-2026-11-24-37a81190.prompts.md) | 2026-11-24 to 2026-11-25 |      22 | M05-T06 saved trips and sharing; M06-T01 offline requirements                                                                                     |
| 11  | [`claude-code-11-2026-11-25-bac348e5`](03-claude-code/claude-code-11-2026-11-25-bac348e5.prompts.md) | 2026-11-25 to 2026-11-27 |      71 | M06-T01 to M06-T04 offline support and saved copies; M07-T04 performance review                                                                   |
| 12  | [`claude-code-12-2026-11-27-326a73ef`](03-claude-code/claude-code-12-2026-11-27-326a73ef.prompts.md) | 2026-11-27 to 2026-11-30 |      71 | M07 release readiness: testing, security, design review, deployment, documentation, and M07-T07                                                   |

Pasted text in a prompt appears inside `<pasted_content>` tags, as it did in the session. In some
pasted handoffs the extraction wrapped each line in backticks; the wording is unchanged.

## 04. Completed application

Desktop screenshots of the completed application at about 1,910 by 905 pixels. Mobile
screenshots are intentionally omitted (developer decision); mobile and installed-app behaviour is
recorded in [`docs/RELEASE_CHECKLIST.md`](../docs/RELEASE_CHECKLIST.md).

| Screenshot                                                            | What it shows                                                                                                                     | Requirements               |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| [`01-discover-desktop.png`](04-application/01-discover-desktop.png)   | Discover page, signed out: name search, eight category filters, the accessible "Landmarks on the map" list, and the statewide map | FR-01, FR-02, FR-03, FR-04 |
| [`02-discover-filtered.png`](04-application/02-discover-filtered.png) | A name search combined with the Waterfall filter on the topographic map, with the Map style selector and the proximity controls   | FR-03, FR-04, FR-06        |
| [`03-landmark-profile.png`](04-application/03-landmark-profile.png)   | A landmark profile: visitor guidance, source attribution, source description and access label, location map, coordinates, reviews | FR-05, FR-09               |
| [`04-favorites.png`](04-application/04-favorites.png)                 | My Favorites, signed in, with map previews and Remove buttons                                                                     | FR-08                      |
| [`05-my-trips.png`](04-application/05-my-trips.png)                   | My Trips: create a named trip and the list of saved trips                                                                         | FR-11                      |
| [`06-trip-detail.png`](04-application/06-trip-detail.png)             | A seven-stop trip: reorder, remove, find nearby, straight-line distances, numbered map markers, Save for offline                  | FR-06, FR-11, FR-12, FR-13 |
| [`07-shared-trip.png`](04-application/07-shared-trip.png)             | The same trip opened by a signed-out visitor through its read-only share link                                                     | FR-12                      |
| [`08-offline-library.png`](04-application/08-offline-library.png)     | The offline library: a landmark and a trip saved to the device, with their last sync times                                        | FR-13                      |
| [`09-sign-in.png`](04-application/09-sign-in.png)                     | The sign-in page, with links to registration and password reset                                                                   | FR-07                      |

FR-14 (offline map regions) was not delivered, so no screenshot shows it.

**Intermediate development steps** (optional in the assignment) have no separate screenshots. The
nearest visual evidence is the five design references in [`docs/design/`](../docs/design/), used
in the M07-T03 visual design review; how each feature evolved is recorded in the dated task
records of [`docs/IMPLEMENTATION_PLAN.md`](../docs/IMPLEMENTATION_PLAN.md).

## Limitations

- **Not exhaustive.** The archives are the conversations the developer exported. They do not claim
  to include every AI interaction in the project. Claude Code archive 12 ends at 2026-11-30 19:11
  UTC, so later prompts, including those for the rest of M07-T07, are not included.
- **Not original interface screenshots.** The transcripts are text extracted by the developer's
  own scripts from each tool's records. The raw exports and the scripts are kept outside the
  repository and are not published.
- **Claude Code responses omitted.** Only the developer's prompts are included. What Claude Code
  did is recorded in [`docs/IMPLEMENTATION_PLAN.md`](../docs/IMPLEMENTATION_PLAN.md) and the commit
  history.
- **Attachments omitted.** Attached files and their contents are not included: 124 ChatGPT
  messages carry the marker "[Additional attachment metadata omitted]", and 17 Gemini prompts note
  an attached file. References to uploaded or generated files remain only as text.
- **Internal records excluded.** Tool calls, internal or system records, and automated messages are
  omitted. Every ChatGPT message is labelled as the active branch. The second ChatGPT archive has
  seven more prompts than responses, and one Gemini prompt has no exported response.
- **Formatting artifacts.** Citation markers (for example `<FileCite …/>`) and markup from the
  exports are kept as extracted.

## Privacy redactions

Automated sanitization was performed by the developer before the evidence was added. It replaced
potentially sensitive values with markers. The marker names describe the kind of value removed.
Counts of the markers in the archives as published:

| Marker                     | Occurrences | Kind of value removed                           |
| -------------------------- | ----------: | ----------------------------------------------- |
| `[USER_HOME]`              |         189 | The local user-profile folder in file paths     |
| `[REDACTED_OPAQUE_VALUE]`  |         103 | Opaque values                                   |
| `[REDACTED_IP]`            |          61 | IP addresses                                    |
| `[REDACTED_EMAIL]`         |          55 | Email addresses                                 |
| `[REDACTED_VALUE]`         |          42 | Other values                                    |
| `[REDACTED_DATABASE_URL]`  |           7 | Database connection strings                     |
| `[REDACTED_DATABASE_HOST]` |           7 | The production database host name (Increment 3) |
| `[REDACTED_URL]`           |           4 | URLs                                            |

**Redactions added in M07-T07 Increment 3 (2026-12-02, developer-approved):**

- The production database host name, which the automated pass had missed, was replaced with
  `[REDACTED_DATABASE_HOST]` in all seven occurrences in `chatgpt-002.interactions.md`. No other
  text was changed.
- In `04-favorites.png`, `05-my-trips.png`, and `08-offline-library.png`, the signed-in account's
  email address in the page header was covered with an opaque bar in a slightly lighter shade of
  the header colour. Image dimensions and all other pixels are unchanged.

**Retained by decision:** the developer's name and GitHub username where they appear in existing
public Git and repository references (commit identity and repository or CI links).

**Privacy review (2026-12-02):** every archive was scanned for email addresses, IP addresses,
connection strings, credentials and API keys of common formats, private keys, tokens, phone and
card numbers, local user paths, and hosting identifiers, and each application screenshot was
inspected visually. After the redactions above, no further sensitive value was found. A pattern
scan and visual review reduce the risk but **do not guarantee** that nothing sensitive remains.
