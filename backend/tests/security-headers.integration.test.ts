import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request, { type Response } from "supertest";
import { createApp, SECURITY_HEADERS } from "../src/app.js";

/**
 * M07-T02 SEC-2 (decision S2 Option A) — baseline security headers on every
 * kind of response the single-origin server produces, without a comprehensive
 * CSP, and with the route-specific privacy headers left intact. Uses a
 * controlled build directory (as routing.integration.test.ts does) so the
 * static, service-worker, and SPA paths are deterministic.
 */

const EXPECTED = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'",
  // M07-T03: the approved origin-only referrer policy, for stylesheet-initiated requests too.
  "referrer-policy": "strict-origin",
};

let root: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "ht-security-headers-"));
  mkdirSync(path.join(root, "assets"));
  writeFileSync(path.join(root, "index.html"), "<!doctype html><title>app</title>\n");
  writeFileSync(path.join(root, "assets", "app-abc123.js"), "export const app = 1;\n");
  writeFileSync(path.join(root, "sw.js"), "self.addEventListener('install', () => {});\n");
  writeFileSync(path.join(root, "manifest.webmanifest"), '{"name":"test"}\n');
  app = createApp({ frontendDistPath: root });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function expectSecurityHeaders(response: Response, label: string) {
  for (const [name, value] of Object.entries(EXPECTED)) {
    expect(response.headers[name], `${label}: ${name}`).toBe(value);
  }
  expect(response.headers["x-powered-by"], `${label}: x-powered-by`).toBeUndefined();
}

describe("security headers (M07-T02, SEC-2)", () => {
  it("the exported set is exactly the approved headers — no comprehensive CSP", () => {
    expect(SECURITY_HEADERS).toEqual({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "frame-ancestors 'none'",
      "Referrer-Policy": "strict-origin",
    });
  });

  it.each([
    ["SPA document", "/"],
    ["SPA deep link", "/trips/00000000-0000-4000-8000-000000000000"],
    ["static asset", "/assets/app-abc123.js"],
    ["service worker", "/sw.js"],
    ["web app manifest", "/manifest.webmanifest"],
    ["missing infrastructure file (JSON 404)", "/assets/missing-000000.js"],
    ["unknown API route (JSON 404)", "/api/v1/does-not-exist"],
    ["public API", "/api/v1/categories"],
    ["protected API without a session (401)", "/api/v1/favorites"],
    ["authentication endpoint", "/api/auth/get-session"],
    ["authentication 404", "/api/auth/not-a-route"],
  ])("%s: %s", async (label, url) => {
    const response = await request(app).get(url);
    expect(response.status, label).toBeLessThan(500);
    expectSecurityHeaders(response, label);
  });

  it("a cookie-bearing state change refused by the CSRF check still carries the headers", async () => {
    // The origin check guards cookie-bearing requests (without a cookie the
    // session check answers 401 first).
    const response = await request(app)
      .post("/api/v1/trips")
      .set("Cookie", "better-auth.session_token=not-a-session")
      .set("Origin", "http://evil.test");
    expect(response.status).toBe(403);
    expectSecurityHeaders(response, "CSRF refusal");
  });

  it("the shared-trip page keeps its own privacy headers alongside the security headers", async () => {
    const response = await request(app).get("/shared/trips/any-token-value");
    expect(response.status).toBe(200);
    expectSecurityHeaders(response, "shared-trip page");
    expect(response.headers["x-robots-tag"]).toBeDefined();
    expect(response.headers["cache-control"]).toMatch(/no-store/);
  });

  it("static assets keep their content types (nosniff relies on correct types)", async () => {
    expect((await request(app).get("/assets/app-abc123.js")).headers["content-type"]).toMatch(
      /javascript/,
    );
    expect((await request(app).get("/sw.js")).headers["content-type"]).toMatch(/javascript/);
    expect((await request(app).get("/")).headers["content-type"]).toMatch(/text\/html/);
  });
});
