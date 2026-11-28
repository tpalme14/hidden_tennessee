import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import { betterAuth } from "better-auth";
import request from "supertest";
import { buildAuthOptions } from "../src/auth/auth-options.js";
import { createClientIpMiddleware } from "../src/auth/client-ip.js";
import { mountBetterAuth } from "../src/auth/mount.js";
import { prisma } from "../src/db/prisma.js";
import { MemoryMailTransport } from "./helpers/memory-mail-transport.js";
import { resetTestDatabase } from "./setup/reset-test-database.js";

/**
 * M07-T05 Increment 1b — `REGISTRATION_ENABLED` enforced on the server, end
 * to end over real HTTP against landmarks_test. Two instances share the test
 * database and the option builder the application uses; they differ only in
 * `registrationEnabled`. Direct API requests (no browser, no frontend) are
 * refused when registration is closed, and existing accounts keep signing in,
 * signing out, and resetting their passwords.
 */

const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct-horse-battery-staple";
const NEW_PASSWORD = "a-brand-new-password-42";
const LINK = /\/reset-password\?token=([A-Za-z0-9]{24})$/m;

function instance(registrationEnabled: boolean, mail: MemoryMailTransport) {
  const auth = betterAuth(
    buildAuthOptions({
      prisma,
      baseUrl: ORIGIN,
      secret: process.env.BETTER_AUTH_SECRET!,
      trustedOrigins: [],
      rateLimitEnabled: false,
      registrationEnabled,
      mailTransport: mail,
    }),
  );
  const app = express();
  app.use(createClientIpMiddleware({ trustedProxyHops: 0 }));
  mountBetterAuth(app, auth);
  return app;
}

const mail = new MemoryMailTransport();
const open = instance(true, mail);
const closed = instance(false, mail);

const signUp = (app: express.Express, email: string, body: Record<string, unknown> = {}) =>
  request(app)
    .post("/api/auth/sign-up/email")
    .send({ name: "", email, password: PASSWORD, ...body });

describe("registration gate (integration, M07-T05 Increment 1b)", () => {
  beforeAll(async () => {
    await resetTestDatabase();
  });
  beforeEach(() => {
    mail.reset();
  });
  afterEach(async () => {
    await resetTestDatabase();
  });

  it("enabled: a direct sign-up request creates the account", async () => {
    const response = await signUp(open, "open@example.test");
    expect(response.status).toBe(200);
    expect(await prisma.user.count({ where: { email: "open@example.test" } })).toBe(1);
  });

  it("disabled: a direct sign-up request is refused with a stable code and writes nothing", async () => {
    const response = await signUp(closed, "closed@example.test");
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.account.count()).toBe(0);
    expect(await prisma.session.count()).toBe(0);
  });

  it("disabled: refused before the handler's own checks, so duplicate or invalid input reveals nothing", async () => {
    await signUp(open, "existing@example.test").expect(200);
    // An existing address answers exactly like a new one (no enumeration), and
    // the handler's password-policy checks never run.
    for (const response of [
      await signUp(closed, "existing@example.test"),
      await signUp(closed, "new@example.test"),
      await signUp(closed, "short@example.test", { password: "short" }),
    ]) {
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
    }
    // A body that fails the library's request schema (1.7.18: name string,
    // email z.email(), non-empty password) is rejected by that check, which
    // runs before any endpoint handler: still a 400, still nothing written.
    for (const body of [{}, { name: "", email: "not-an-email", password: PASSWORD }]) {
      const response = await request(closed).post("/api/auth/sign-up/email").send(body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: "VALIDATION_ERROR" });
    }
    expect(await prisma.user.count()).toBe(1);
  });

  it("disabled: an existing account still signs in and out, and resets its password", async () => {
    await signUp(open, "member@example.test").expect(200);

    const signIn = await request(closed)
      .post("/api/auth/sign-in/email")
      .send({ email: "member@example.test", password: PASSWORD });
    expect(signIn.status).toBe(200);
    const cookies = (signIn.headers["set-cookie"] as unknown as string[]).map(
      (c) => c.split(";")[0]!,
    );
    const session = await request(closed).get("/api/auth/get-session").set("Cookie", cookies);
    expect(session.body?.user?.email).toBe("member@example.test");
    const signOut = await request(closed)
      .post("/api/auth/sign-out")
      .set("Cookie", cookies)
      .set("Origin", ORIGIN);
    expect(signOut.status).toBe(200);

    const reset = await request(closed)
      .post("/api/auth/request-password-reset")
      .send({ email: "member@example.test", redirectTo: "/reset-password" });
    expect(reset.status).toBe(200);
    await expect.poll(() => mail.messages.length).toBe(1);
    const token = mail.messages[0]!.text.match(LINK)![1]!;
    const completed = await request(closed)
      .post("/api/auth/reset-password")
      .send({ token, newPassword: NEW_PASSWORD });
    expect(completed.status).toBe(200);
    const again = await request(closed)
      .post("/api/auth/sign-in/email")
      .send({ email: "member@example.test", password: NEW_PASSWORD });
    expect(again.status).toBe(200);
  });
});
