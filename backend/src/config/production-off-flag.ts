/**
 * Shared parsing for boolean release gates that are OFF by default in
 * production and ON everywhere else (`TRIP_SHARING_ENABLED`,
 * `REGISTRATION_ENABLED`). An explicit "true"/"1" or "false"/"0" is always
 * respected; any other non-empty value is a startup error, the same parsing as
 * the other boolean settings in env.ts.
 *
 * Dependency-free so each rule can be unit-tested without loading the
 * application's required environment.
 */
export function resolveProductionOffFlag(
  variable: string,
  value: string | undefined,
  nodeEnv: string,
): boolean {
  if (value === undefined || value === "") return nodeEnv !== "production";
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  throw new Error(`Environment variable ${variable} must be "true" or "false"`);
}
