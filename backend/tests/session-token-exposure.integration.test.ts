import { afterEach, beforeAll, describe, expect, it } from "vitest";
import request, { type Response } from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { resetTestDatabase } from "./setup/reset-test-database.js";

/**
 * M07-T02 SEC-1 — no session token in any authentication response body
 * (Specification 3 §9.1), across every Better Auth endpoint this
 * configuration enables, with real HTTP requests, real cookies, and the
 * real `landmarks_test` database. The HttpOnly cookie stays the token's only
 * carrier: it is still issued, still works, and is still cleared on sign-out.
 */

const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct-horse-battery-staple";
const app = createApp();

function sessionCookieHeaders(response: Response): string[] {
  const cookies = (response.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  return cookies.filter((c) => c.startsWith("better-auth.session_token="));
}

/** Every session token currently stored — whatever a body must never contain. */
async function storedTokens(): Promise<string[]> {
  return (await prisma.session.findMany({ select: { token: true } })).map((s) => s.token);
}

function expectNoToken(response: Response, tokens: string[], label: string) {
  for (const token of tokens) {
    expect(response.text.includes(token), `${label}: body contains a session token`).toBe(false);
  }
  const body: unknown = response.body;
  if (body && typeof body === "object") {
    expect(body, `${label}: top-level token field`).not.toHaveProperty("token");
    const session = (body as { session?: unknown }).session;
    if (session && typeof session === "object") {
      expect(session, `${label}: session.token field`).not.toHaveProperty("token");
    }
  }
}

describe("session tokens never appear in authentication response bodies (M07-T02, SEC-1)", () => {
  beforeAll(async () => {
    await resetTestDatabase();
  });
  afterEach(async () => {
    await resetTestDatabase();
  });

  it("covers every enabled endpoint while a session exists, and the cookie still carries the session", async () => {
    const email = "exposure@example.com";
    const signUp = await request(app)
      .post("/api/auth/sign-up/email")
      .send({ name: "", email, password: PASSWORD });
    expect(signUp.status).toBe(200);
    expect(signUp.body.user.email).toBe(email);

    const signIn = await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email, password: PASSWORD });
    expect(signIn.status).toBe(200);
    expect(signIn.body).toEqual({
      redirect: false,
      user: expect.objectContaining({ email }),
    });
    const issued = sessionCookieHeaders(signIn);
    expect(issued).toHaveLength(1); // exactly one, not duplicated by the after hook
    expect(issued[0]).toMatch(/; HttpOnly; SameSite=Lax$/);
    const cookie = issued[0]!.split(";")[0]!;
    const tokens = await storedTokens();
    expect(tokens).toHaveLength(1);
    expect(decodeURIComponent(cookie.split("=")[1]!).split(".")[0]).toBe(tokens[0]);

    const responses: [string, Response][] = [
      ["sign-up", signUp],
      ["sign-in", signIn],
    ];

    // Session restoration from the cookie alone.
    const session = await request(app).get("/api/auth/get-session").set("Cookie", cookie);
    expect(session.status).toBe(200);
    expect(session.body.user.email).toBe(email);
    expect(typeof session.body.session.id).toBe("string");
    responses.push(["get-session", session]);

    // A second sign-up for the same address (generic duplicate response).
    responses.push([
      "duplicate sign-up",
      await request(app)
        .post("/api/auth/sign-up/email")
        .send({ name: "", email, password: PASSWORD }),
    ]);
    // A failing sign-in, the library's ok/error endpoints, and both reset endpoints.
    responses.push([
      "failed sign-in",
      await request(app).post("/api/auth/sign-in/email").send({ email, password: "wrong-pass" }),
    ]);
    responses.push(["ok", await request(app).get("/api/auth/ok")]);
    responses.push(["error", await request(app).get("/api/auth/error")]);
    responses.push([
      "request-password-reset",
      await request(app)
        .post("/api/auth/request-password-reset")
        .set("Origin", ORIGIN)
        .send({ email }),
    ]);
    responses.push([
      "reset-password (invalid token)",
      await request(app)
        .post("/api/auth/reset-password")
        .set("Origin", ORIGIN)
        .send({ token: "not-a-real-token", newPassword: "another-good-password" }),
    ]);

    // Sign-out still revokes through the cookie and clears it.
    const signOut = await request(app)
      .post("/api/auth/sign-out")
      .set("Cookie", cookie)
      .set("Origin", ORIGIN)
      .send({});
    expect(signOut.status).toBe(200);
    expect(signOut.body).toEqual({ success: true });
    expect(signOut.headers["set-cookie"]).toContain(
      "better-auth.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax",
    );
    responses.push(["sign-out", signOut]);
    expect(await prisma.session.count()).toBe(0);
    expect((await request(app).get("/api/auth/get-session").set("Cookie", cookie)).body).toBeNull();

    for (const [label, response] of responses) expectNoToken(response, tokens, label);
  });
});
