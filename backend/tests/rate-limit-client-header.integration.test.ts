import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { betterAuth } from "better-auth";
import request, { type Test } from "supertest";
import { RATE_LIMIT_RULES, buildAuthOptions } from "../src/auth/auth-options.js";
import { createClientIpMiddleware } from "../src/auth/client-ip.js";
import { mountBetterAuth } from "../src/auth/mount.js";
import { prisma } from "../src/db/prisma.js";
import { MemoryMailTransport } from "./helpers/memory-mail-transport.js";
import { resetTestDatabase } from "./setup/reset-test-database.js";

/**
 * M07-T05 Phase 2 — database-backed rate limiting with the `cf-connecting-ip`
 * header source and zero trusted hops, on landmarks_test, mounted like
 * src/app.ts. Shows the APPLICATION's behavior: per-client buckets from the
 * header, spoofed forwarding headers ignored, a single shared bucket for a
 * missing or invalid header, and Better Auth's IPv6 /64 grouping. It does NOT
 * prove that Cloudflare refuses client-supplied headers on the hosted service.
 */

const SIGN_IN = RATE_LIMIT_RULES["/sign-in/email"];

function buildApp() {
  const auth = betterAuth(
    buildAuthOptions({
      prisma,
      baseUrl: "http://localhost:3000",
      secret: process.env.BETTER_AUTH_SECRET!,
      trustedOrigins: [],
      rateLimitEnabled: true,
      registrationEnabled: true,
      mailTransport: new MemoryMailTransport(),
    }),
  );
  const app = express();
  app.set("trust proxy", 0);
  app.use(createClientIpMiddleware({ trustedProxyHops: 0, clientIpHeader: "cf-connecting-ip" }));
  mountBetterAuth(app, auth);
  return app;
}

const app = buildApp();

function signIn(headers: Record<string, string>): Test {
  return request(app)
    .post("/api/auth/sign-in/email")
    .set(headers)
    .send({ email: "nobody@example.test", password: "not-the-password-123" });
}

async function keys(): Promise<string[]> {
  return (await prisma.rateLimit.findMany({ orderBy: { key: "asc" } })).map((r) => r.key);
}

async function countOf(key: string): Promise<number | undefined> {
  return (await prisma.rateLimit.findUnique({ where: { key } }))?.count;
}

describe("rate limiting with the cf-connecting-ip header source (integration)", () => {
  beforeAll(async () => {
    await resetTestDatabase();
  });
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await resetTestDatabase();
  });

  it("independent clients get independent budgets keyed by the header address", async () => {
    for (let i = 0; i < SIGN_IN.max; i++) {
      expect((await signIn({ "cf-connecting-ip": "203.0.113.10" })).status).toBe(401);
    }
    expect((await signIn({ "cf-connecting-ip": "203.0.113.10" })).status).toBe(429);
    // A different client is unaffected.
    expect((await signIn({ "cf-connecting-ip": "198.51.100.20" })).status).toBe(401);
    expect(await countOf("203.0.113.10|/sign-in/email")).toBe(SIGN_IN.max);
    expect(await countOf("198.51.100.20|/sign-in/email")).toBe(1);
  });

  it("a spoofed X-Forwarded-For changes nothing: both requests share the header client's key", async () => {
    await signIn({ "cf-connecting-ip": "203.0.113.10" });
    await signIn({ "cf-connecting-ip": "203.0.113.10", "x-forwarded-for": "198.51.100.66" });
    expect(await keys()).toEqual(["203.0.113.10|/sign-in/email"]);
    expect(await countOf("203.0.113.10|/sign-in/email")).toBe(2);
  });

  it("missing, malformed, or multi-value headers all fall into ONE shared bucket, ignoring forwarding headers", async () => {
    await signIn({});
    await signIn({ "x-forwarded-for": "198.51.100.66" });
    await signIn({ "cf-connecting-ip": "not-an-address" });
    await signIn({ "cf-connecting-ip": "203.0.113.10, 198.51.100.20" });
    const all = await keys();
    expect(all).toHaveLength(1);
    const [shared] = all;
    // The socket peer, as Better Auth normalizes it (IPv4 loopback, or ::1 reduced to its /64).
    expect(shared).toMatch(
      /^(127\.0\.0\.1|0000:0000:0000:0000:0000:0000:0000:0000)\|\/sign-in\/email$/,
    );
    expect(await countOf(shared!)).toBe(4);
  });

  it("the shared fallback bucket is enforced: it cannot be escaped by changing forwarding headers", async () => {
    for (let i = 0; i < SIGN_IN.max; i++) {
      await signIn({ "x-forwarded-for": `198.51.100.${i + 1}` });
    }
    expect((await signIn({ "x-forwarded-for": "198.51.100.99" })).status).toBe(429);
    // A valid header client still has its own budget.
    expect((await signIn({ "cf-connecting-ip": "203.0.113.10" })).status).toBe(401);
  });

  it("IPv6 clients are grouped per /64 (Better Auth normalization preserved)", async () => {
    await signIn({ "cf-connecting-ip": "2001:db8:aa:bbb::1" });
    await signIn({ "cf-connecting-ip": "2001:db8:aa:bbb:ffff::2" }); // same /64
    await signIn({ "cf-connecting-ip": "2001:db8:aa:ccc::1" }); // different /64
    expect(await keys()).toEqual([
      "2001:0db8:00aa:0bbb:0000:0000:0000:0000|/sign-in/email",
      "2001:0db8:00aa:0ccc:0000:0000:0000:0000|/sign-in/email",
    ]);
    expect(await countOf("2001:0db8:00aa:0bbb:0000:0000:0000:0000|/sign-in/email")).toBe(2);
  });
});
