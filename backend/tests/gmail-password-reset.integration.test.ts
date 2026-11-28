import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { betterAuth } from "better-auth";
import request from "supertest";
import { buildAuthOptions } from "../src/auth/auth-options.js";
import { createClientIpMiddleware } from "../src/auth/client-ip.js";
import { mountBetterAuth } from "../src/auth/mount.js";
import { prisma } from "../src/db/prisma.js";
import {
  GMAIL_SEND_SCOPE,
  GMAIL_SEND_URL,
  GOOGLE_TOKEN_URL,
  GmailApiMailTransport,
  type FetchLike,
} from "../src/mail/gmail-transport.js";
import { resetTestDatabase } from "./setup/reset-test-database.js";

/**
 * M07-T05 Increment 1c — the real password-reset flow over HTTP against
 * landmarks_test, delivering through the Gmail API transport with SYNTHETIC
 * credentials and a mocked Google (no network, no account, no real email).
 * The reset protections are the existing ones; this proves the new transport
 * plugs into them unchanged: neutral answers, a single-use 30-minute token,
 * the 503 gate when the provider is unavailable, and no secrets in logs.
 */

const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct-horse-battery-staple";
const NEW_PASSWORD = "a-brand-new-password-42";
const CLIENT_SECRET = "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";
const REFRESH_TOKEN = "1//synthetic-integration-refresh-token";
const ACCESS_TOKEN = "ya29.synthetic-integration-access-token";
const LINK = /http:\/\/localhost:3000\/reset-password\?token=([A-Za-z0-9]{24})/;

const calls: { url: string; body?: string; authorization?: string }[] = [];
let tokenReply: { status: number; body: unknown } = {
  status: 200,
  body: { access_token: ACCESS_TOKEN, expires_in: 3599, scope: GMAIL_SEND_SCOPE },
};
const fakeFetch: FetchLike = async (url, init) => {
  calls.push({ url, body: init.body, authorization: init.headers.authorization });
  const reply = url === GOOGLE_TOKEN_URL ? tokenReply : { status: 200, body: { id: "m1" } };
  return {
    ok: reply.status < 300,
    status: reply.status,
    json: async () => reply.body,
  };
};

function buildApp() {
  const gmail = new GmailApiMailTransport({
    clientId: "synthetic-client.apps.googleusercontent.com",
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    from: "Hidden Tennessee <hidden.tennessee.mail@gmail.com>",
    fetch: fakeFetch,
    verifyBackoffMs: 0,
  });
  const auth = betterAuth(
    buildAuthOptions({
      prisma,
      baseUrl: ORIGIN,
      secret: process.env.BETTER_AUTH_SECRET!,
      trustedOrigins: [],
      rateLimitEnabled: false,
      registrationEnabled: true,
      mailTransport: gmail,
    }),
  );
  const app = express();
  app.use(createClientIpMiddleware({ trustedProxyHops: 0 }));
  mountBetterAuth(app, auth);
  return app;
}

/** The reset link inside the single message sent through the mocked Gmail API. */
function sentResetToken(): string {
  const sends = calls.filter((c) => c.url === GMAIL_SEND_URL);
  expect(sends).toHaveLength(1);
  expect(sends[0]!.authorization).toBe(`Bearer ${ACCESS_TOKEN}`);
  const raw = (JSON.parse(sends[0]!.body!) as { raw: string }).raw;
  const message = Buffer.from(raw, "base64url").toString("utf8");
  expect(message).toContain("To: member@example.test");
  const body = Buffer.from(message.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""), "base64").toString(
    "utf8",
  );
  return body.match(LINK)![1]!;
}

describe("password reset through the Gmail API transport (integration, M07-T05 Increment 1c)", () => {
  let logged: string[] = [];
  beforeAll(async () => {
    await resetTestDatabase();
  });
  beforeEach(() => {
    calls.length = 0;
    tokenReply = {
      status: 200,
      body: { access_token: ACCESS_TOKEN, expires_in: 3599, scope: GMAIL_SEND_SCOPE },
    };
    logged = [];
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(" "));
      });
    }
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await resetTestDatabase();
  });

  it("a reset request is answered neutrally, delivered via Gmail, and its single-use link resets the password", async () => {
    const app = buildApp();
    await request(app)
      .post("/api/auth/sign-up/email")
      .send({ name: "", email: "member@example.test", password: PASSWORD })
      .expect(200);

    const requested = await request(app)
      .post("/api/auth/request-password-reset")
      .send({ email: "member@example.test", redirectTo: "/reset-password" });
    expect(requested.status).toBe(200);
    expect(JSON.stringify(requested.body)).not.toContain("token=");

    await vi.waitFor(() => expect(calls.some((c) => c.url === GMAIL_SEND_URL)).toBe(true));
    const token = sentResetToken();
    await request(app)
      .post("/api/auth/reset-password")
      .send({ token, newPassword: NEW_PASSWORD })
      .expect(200);
    const reused = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, newPassword: "yet-another-password-7" });
    expect(reused.status).toBe(400);
    await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email: "member@example.test", password: NEW_PASSWORD })
      .expect(200);

    const all = logged.join("\n");
    for (const secret of [
      CLIENT_SECRET,
      REFRESH_TOKEN,
      ACCESS_TOKEN,
      token,
      "member@example.test",
    ]) {
      expect(all).not.toContain(secret);
    }
  });

  it("a revoked refresh token makes reset requests answer the existing 503, for any address, with nothing created or sent", async () => {
    tokenReply = {
      status: 400,
      body: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    };
    const app = buildApp();
    await request(app)
      .post("/api/auth/sign-up/email")
      .send({ name: "", email: "member@example.test", password: PASSWORD })
      .expect(200);

    for (const email of ["member@example.test", "unknown@example.test"]) {
      const response = await request(app)
        .post("/api/auth/request-password-reset")
        .send({ email, redirectTo: "/reset-password" });
      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({ code: "RESET_UNAVAILABLE" });
    }
    expect(await prisma.verification.count()).toBe(0);
    expect(calls.filter((c) => c.url === GMAIL_SEND_URL)).toHaveLength(0);
    const all = logged.join("\n");
    expect(all).toContain("invalid_grant");
    for (const secret of [CLIENT_SECRET, REFRESH_TOKEN, "Token has been expired or revoked."]) {
      expect(all).not.toContain(secret);
    }
  });
});
