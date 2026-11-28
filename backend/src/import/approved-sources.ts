import type { LandmarkSourceFile, SensitivityReviewStatus } from "@prisma/client";

/**
 * Trusted-source classification (ADR-015; Specification 7 §10.4.3 as amended
 * 2026-11-27; developer decisions C1 and C4).
 *
 * The EXPLICITLY APPROVED source configuration: the source files whose
 * landmarks an approved publisher intentionally publishes. Authorization comes
 * from this code-reviewed list, keyed by the `LandmarkSourceFile` the importer
 * derives from the fixed filename mapping, never from a GPX file's own
 * (editable) metadata. Adding a source requires an explicit developer
 * decision and a change here.
 *
 * Approved source: Tennessee Landforms (https://tnlandforms.us/landforms/),
 * compiled by Tom Dunigan — all eight GPX category files.
 */
export const APPROVED_SOURCE_FILES: ReadonlySet<LandmarkSourceFile> = new Set<LandmarkSourceFile>([
  "TNARCHES",
  "TNBALDS",
  "TNFALLS",
  "TNLAKES",
  "TNOTHER",
  "TNPEAKS",
  "TNROCKS",
  "TNSINKS",
]);

/**
 * The classification of a NEWLY INSERTED landmark: `PUBLIC` for an approved
 * source, otherwise the conservative `UNREVIEWED`. Used only on insert;
 * updates, retirements, and reactivations never change an existing
 * classification, so an explicit `SENSITIVE` (or any other) value is
 * always preserved.
 */
export function initialSensitivityFor(
  sourceFile: LandmarkSourceFile,
  approvedSources: ReadonlySet<LandmarkSourceFile> = APPROVED_SOURCE_FILES,
): SensitivityReviewStatus {
  return approvedSources.has(sourceFile) ? "PUBLIC" : "UNREVIEWED";
}
