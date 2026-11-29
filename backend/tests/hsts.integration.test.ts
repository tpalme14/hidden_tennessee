import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request, { type Response } from "supertest";
import { HSTS_VALUE, createApp, strictTransportSecurityFor } from "../src/app.js";

/**
 * M07-T05 Phase 2 (developer decision Z6) — production-only HTTP Strict
 * Transport Security. Render does not send the header (verified on the
 * deployed service), so the application does: one year, no includeSubDomains,
 * no preload, and only for a production HTTPS origin. Local and rehearsal HTTP
 * servers never send it. Uses a controlled build directory like the other
 * security-header tests.
 */

let root: string;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "ht-hsts-"));
  mkdirSync(path.join(root, "assets"));
  writeFileSync(path.join(root, "index.html"), "<!doctype html><title>app</title>\n");
  writeFileSync(path.join(root, "assets", "app-abc12345.js"), "export const app = 1;\n");
  writeFileSync(path.join(root, "sw.js"), "self.addEventListener('install', () => {});\n");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** How many Strict-Transport-Security lines the response actually carries. */
function hstsLines(response: Response): string[] {
  const raw = (response as unknown as { res: { rawHeaders: string[] } }).res.rawHeaders;
  const values: string[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    if (raw[i]!.toLowerCase() === "strict-transport-security") values.push(raw[i + 1]!);
  }
  return values;
}

describe("strictTransportSecurityFor", () => {
  it("is set only for production with an HTTPS origin", () => {
    expect(strictTransportSecurityFor("production", "https://hidden-tennessee.onrender.com")).toBe(
      "max-age=31536000",
    );
    expect(strictTransportSecurityFor("production", "http://localhost:3100")).toBeNull();
    expect(strictTransportSecurityFor("development", "https://example.test")).toBeNull();
    expect(strictTransportSecurityFor("test", "https://example.test")).toBeNull();
  });

  it("is one year with no includeSubDomains and no preload", () => {
    expect(HSTS_VALUE).toBe("max-age=31536000");
    expect(HSTS_VALUE).not.toMatch(/includeSubDomains|preload/i);
  });
});

describe("HSTS on responses (integration)", () => {
  const production = () =>
    createApp({
      frontendDistPath: root,
      strictTransportSecurity: strictTransportSecurityFor("production", "https://example.test"),
    });

  it.each([
    ["SPA document", "/"],
    ["SPA deep link", "/trips"],
    ["hashed asset", "/assets/app-abc12345.js"],
    ["service worker", "/sw.js"],
    ["health", "/health"],
    ["public API", "/api/v1/landmarks?limit=1"],
    ["unknown API path", "/api/does-not-exist"],
    ["auth endpoint", "/api/auth/get-session"],
  ])("production HTTPS: exactly one header on the %s", async (_label, url) => {
    const response = await request(production()).get(url);
    expect(hstsLines(response)).toEqual(["max-age=31536000"]);
  });

  it("this test environment (HTTP origin, not production) sends no HSTS: local HTTP is unaffected", async () => {
    const app = createApp({ frontendDistPath: root });
    for (const url of ["/", "/health", "/api/does-not-exist"]) {
      expect(hstsLines(await request(app).get(url))).toEqual([]);
    }
  });

  it("a production server on an HTTP origin (e.g. a local rehearsal) sends no HSTS", async () => {
    const app = createApp({
      frontendDistPath: root,
      strictTransportSecurity: strictTransportSecurityFor("production", "http://localhost:3100"),
    });
    expect(hstsLines(await request(app).get("/"))).toEqual([]);
  });
});
