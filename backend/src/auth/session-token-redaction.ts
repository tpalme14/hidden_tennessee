import { createAuthMiddleware } from "better-auth/api";

/**
 * Session tokens never appear in authentication response BODIES (M07-T02,
 * SEC-1; Specification 3 §9.1: "Do not expose … session tokens … in API
 * responses"). The session cookie (HttpOnly) is the only carrier of the
 * token; the frontend never reads it from a body.
 *
 * In the installed Better Auth 1.7.18 the enabled endpoints that put a session
 * token in their JSON body are `/sign-in/email` (`token`), `/sign-up/email`
 * (`token`, always `null` here because `autoSignIn` is off), and
 * `/get-session` (`session.token`). The others (`/sign-out`,
 * `/request-password-reset`, `/reset-password`, `/ok`, `/error`) carry none.
 *
 * Mechanism: the library's supported `hooks.after` (verified in
 * dist/api/dispatch.mjs `runAfterHooks`): a value returned by an after hook
 * replaces the endpoint's result; its status is kept and its response
 * headers — including every `Set-Cookie` — stay those the endpoint
 * accumulated. Applied to every auth response (not a path list) so a future
 * endpoint or library field in the same places is covered too. Errors,
 * `Response` objects, `null`, and non-objects are passed through untouched.
 */

/** A copy of `body` without top-level `token` or `session.token`; the same object when neither is present. */
export function withoutSessionTokens(body: unknown): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return body;
  const record = body as Record<string, unknown>;
  const session = record.session;
  const sessionHasToken =
    typeof session === "object" &&
    session !== null &&
    !Array.isArray(session) &&
    "token" in session;
  if (!("token" in record) && !sessionHasToken) return body;

  const copy: Record<string, unknown> = { ...record };
  delete copy.token;
  if (sessionHasToken) {
    const sessionCopy: Record<string, unknown> = { ...(session as Record<string, unknown>) };
    delete sessionCopy.token;
    copy.session = sessionCopy;
  }
  return copy;
}

export const sessionTokenRedactionHook = createAuthMiddleware(async (ctx) => {
  const returned: unknown = ctx.context.returned;
  if (returned instanceof Error || returned instanceof Response) return;
  const redacted = withoutSessionTokens(returned);
  if (redacted === returned) return;
  // A different value is only ever a plain-object copy (see withoutSessionTokens).
  return ctx.json(redacted as Record<string, unknown>);
});
