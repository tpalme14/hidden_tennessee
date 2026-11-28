import { resolveProductionOffFlag } from "./production-off-flag.js";

/**
 * `REGISTRATION_ENABLED` (M07-T05 Increment 1b; Specification 3 §4.1 and
 * §10.2 decision 7 as amended 2026-11-28).
 *
 * Whether new accounts can be created. OFF by default in production and ON
 * everywhere else (local development and the test suites); an explicit
 * "true"/"1" or "false"/"0" is always respected. When off, Better Auth's own
 * `emailAndPassword.disableSignUp` refuses `/api/auth/sign-up/email` on the
 * server — including direct API requests — before any validation or database
 * work. Sign-in, sign-out, password reset, and every other feature are
 * unaffected.
 *
 * An enforcement mechanism for a release gate, NOT an approval: turning it on
 * in production requires the developer's explicit authorization after the
 * applicable security and release gates (trusted proxy hops, password-reset
 * delivery) are satisfied.
 */
export const REGISTRATION_ENABLED_VARIABLE = "REGISTRATION_ENABLED";

export function resolveRegistrationEnabled(value: string | undefined, nodeEnv: string): boolean {
  return resolveProductionOffFlag(REGISTRATION_ENABLED_VARIABLE, value, nodeEnv);
}
