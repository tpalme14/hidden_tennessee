# Personas and User Stories

**Status:** written 2026-11-30 (M07-T07 Increment 1) at the developer's direction. The document
has two parts, and they must not be confused:

- **Part A: original planning material.** Quoted from documents that existed before
  implementation. It is unchanged.
- **Part B: retrospective consolidation (M07-T07).** Written **after** the application was built,
  to present the existing requirements as persona profiles and user stories. **These profiles and
  stories did not exist during planning or implementation.** They add no new functional or
  non-functional requirement: every item is derived from, and traced to, `docs/PROJECT_PLAN.md`
  and the approved specifications. Where a story and its source differ, the source governs.

The original planning documents are unchanged.

## Part A: Original planning material

### User groups and needs (`docs/PROJECT_PLAN.md` §4, in the repository's first commit, 2026-11-07)

`PROJECT_PLAN.md` §4 defines the target users as user groups rather than detailed personas:

- **Primary users:** Day Hikers, Outdoor Explorers, and Nature Photographers (§4.1).
- **Secondary users:** Backpackers and Experienced Hikers, and Casual Travelers (§4.2).
- **User needs** (§4.3): discover landmarks geographically; search and filter by type; access
  information about individual landmarks; identify landmarks near other destinations; save
  locations; organize landmarks into trip itineraries; and access previously downloaded
  information without an internet connection.

The problem statement (§2) adds the context behind those needs: information is fragmented across
websites and datasets, and outdoor exploration often happens with unreliable cellular coverage.

### User stories (`specs/TRIP_PLANNING_SPEC.md` §2)

Specification 5 is the only planning document written as user stories. Its §2 is part of the
approved specification (Version 1.0, 2026-10-29); its amendment record lists no change to §2. It
covers FR-11 and FR-12 and reads, in short: as a signed-in user, I can create a named trip; add
landmarks from discovery or a profile; view and reorder the stops; remove stops, rename, and
delete the trip; see when a saved landmark is no longer available without exposing restricted
locations; never view or change another user's private trip (a shared trip only through its valid
link); and enable or disable a read-only share link for my own trip. See the specification for
the exact text.

The other specifications express their requirements as rules and acceptance criteria rather than
as user stories.

## Part B: Retrospective consolidation (M07-T07, 2026-11-30)

### Persona profiles

Each profile expands one user group from `PROJECT_PLAN.md` §4 using only the needs, problem
statement, and goals already in that plan. The profiles have no invented names, demographics, or
quotations.

| Persona (source)                                  | Goals (from §3 and §4.3)                                                                                     | Context and constraints (from §2 and the specifications)                                                                     | Features that serve them                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Day Hiker** (primary, §4.1)                     | Find landmarks to visit on a short outing, within a chosen area or near a location                            | Uses desktop or mobile layouts (§7.1); may have unreliable coverage (§2); many locations are on private land or off-trail (Spec 2 profile guidance) | Map discovery, proximity search, profiles, offline copies |
| **Outdoor Explorer** (primary, §4.1)              | Discover lesser-known features that conventional hiking resources do not show                                  | Information is otherwise spread across websites and datasets; coordinates may be approximate                                  | Map, search, category filters, source attribution       |
| **Nature Photographer** (primary, §4.1)           | Find scenic features such as waterfalls, arches, and balds, and keep a list of candidates                      | Chooses by feature type and location                                                                                          | Category filters, favorites, profiles, topographic map  |
| **Backpacker or Experienced Hiker** (secondary, §4.2) | Plan excursions that combine several landmarks                                                              | Needs the order of stops and their separation; travels where connectivity is unreliable                                      | Trips, nearby landmarks, distances, offline trip copies |
| **Casual Traveler** (secondary, §4.2)             | Visit natural attractions while travelling through Tennessee                                                   | May browse without an account (FR-11); can receive a read-only shared trip (FR-12)                                         | Anonymous browsing, proximity search, shared trip links |

### User stories

Format: *As a [persona], I want [capability] so that [benefit].* The capability comes from the
cited requirement; the benefit comes from `PROJECT_PLAN.md` §2–§4 or from the cited requirement itself. Tests and status are in
[`REQUIREMENTS_TRACEABILITY.md`](REQUIREMENTS_TRACEABILITY.md).

| ID     | User story                                                                                                                                                                  | Source                         | Status        |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| US-01  | As an Outdoor Explorer, I want to see Tennessee's natural landmarks on an interactive map so that I can find features that conventional resources miss.                     | FR-01; Spec 2 §3               | Delivered     |
| US-02  | As a Nature Photographer, I want landmarks classified and filterable by feature type so that I can focus on waterfalls, arches, or balds.                                   | FR-02, FR-04; Spec 2 §4.2      | Delivered     |
| US-03  | As an Outdoor Explorer, I want to search landmarks by name so that I can find a landmark I have heard of.                                                                  | FR-03; Spec 2 §4.1             | Delivered     |
| US-04  | As a Day Hiker, I want a profile page for each landmark so that I can review its available information and access guidance before going.                                  | FR-05; Spec 2 §6               | Delivered     |
| US-05  | As a Day Hiker, I want to find landmarks within a map area or near a location so that I can plan an outing close to where I am or will be.                                 | FR-06; Spec 2 §5               | Delivered     |
| US-06  | As a Backpacker, I want to find landmarks near a stop in my trip so that I can add nearby destinations to the same excursion.                                               | FR-06; Spec 5 (nearby)         | Delivered     |
| US-07  | As any user who wants personal features, I want to register and sign in securely so that my favorites, reviews, and trips belong to my account.                            | FR-07; Spec 3 §3–§5            | Delivered     |
| US-08  | As a Nature Photographer, I want to save and remove favorite landmarks so that I can keep a list of candidates.                                                            | FR-08; Spec 3 §6               | Delivered     |
| US-09  | As a Day Hiker who has visited a landmark, I want to rate and review it so that I can contribute my assessment (goal 4, "contribute ratings and reviews").                                                     | FR-09; Spec 4 §3–§5            | Delivered     |
| US-10  | As a review author, I want to edit or delete my own review, and only mine, so that my contribution stays accurate and under my control.                                    | FR-10; Spec 4 §4.2–§4.3        | Delivered     |
| US-11  | As a Backpacker, I want to create a trip and add several landmarks to it so that I can organize a multi-landmark excursion.                                                 | FR-11; Spec 5 §2, §5.1, §6     | Delivered     |
| US-12  | As a Backpacker, I want to reorder, remove, rename, and delete trips and stops so that my plan reflects what I intend to do.                                                | FR-12; Spec 5 §2, §5.5, §6     | Delivered     |
| US-13  | As a Casual Traveler, I want to share a read-only link to my trip, and turn it off later, so that companions can see the plan without an account.                          | FR-12; Spec 5 §2, §5.4         | Delivered     |
| US-14  | As a Day Hiker, I want to save selected landmarks and my trips to my device so that I can read them where there is no connection.                                          | FR-13; Spec 6 §3–§4            | Delivered     |
| US-15  | As a Backpacker, I want to download map regions for offline use so that I can navigate without coverage.                                                                   | FR-14; Spec 6 §7.4             | **Deferred**: not delivered (developer decision 2026-10-30) |
| US-16  | As a keyboard or assistive-technology user, I want every essential task, including map tasks, to have an accessible alternative so that I can use the application fully. | NFR §7.2; Spec 2 §3.3, §8      | Delivered (automated and keyboard evidence; no screen-reader verification) |

US-15 records the original FR-14 aim only to show that it is deferred. The static overview images
of saved copies (Spec 6 §7.5) are not offline map regions and do not satisfy it.
