import { describe, expect, it } from "vitest";
import { withoutSessionTokens } from "../src/auth/session-token-redaction.js";

/** M07-T02 SEC-1 — the pure body transformation behind the auth after hook. */
describe("withoutSessionTokens", () => {
  it("removes the top-level token of a sign-in body and keeps every other field", () => {
    const user = { id: "u", email: "a@b.co" };
    expect(withoutSessionTokens({ redirect: false, token: "secret", user })).toEqual({
      redirect: false,
      user,
    });
  });

  it("removes a null top-level token (registration with autoSignIn off)", () => {
    expect(withoutSessionTokens({ token: null, user: { id: "u" } })).toEqual({ user: { id: "u" } });
  });

  it("removes session.token from a get-session body and keeps the session's other fields", () => {
    const body = {
      session: { id: "s", userId: "u", token: "secret", expiresAt: "x" },
      user: { id: "u" },
    };
    expect(withoutSessionTokens(body)).toEqual({
      session: { id: "s", userId: "u", expiresAt: "x" },
      user: { id: "u" },
    });
    expect(body.session.token).toBe("secret"); // the input is not mutated
  });

  it("returns the very same value when there is nothing to remove", () => {
    for (const body of [null, { success: true }, { status: true }, [1, 2], "text", 7]) {
      expect(withoutSessionTokens(body)).toBe(body);
    }
  });
});
