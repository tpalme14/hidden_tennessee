import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, HASHED_ASSET_CACHE_CONTROL } from "../src/app.js";

/**
 * M07-T05 (developer decision Z8): long-term caching ONLY for content-hashed
 * build assets under `/assets/`. A controlled build directory guarantees which
 * files exist; nothing in the repository is written. Every other path keeps
 * its existing caching — in particular the service worker, the manifest, the
 * HTML shell, icons, root-level Workbox files, the API, and the shared-trip
 * page (which has its own no-store policy).
 */
describe("hashed-asset caching (Z8)", () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), "ht-asset-cache-"));
    mkdirSync(path.join(root, "assets"), { recursive: true });
    mkdirSync(path.join(root, "icons"));
    writeFileSync(path.join(root, "index.html"), "<!doctype html><title>shell</title>");
    writeFileSync(path.join(root, "assets", "index-ChGcAMMt.js"), "export const a = 1;\n");
    writeFileSync(path.join(root, "assets", "index-C3cRfBK9.css"), "body{}\n");
    writeFileSync(path.join(root, "assets", "inter-latin-wght-normal-Dx4kXJAl.woff2"), "font");
    writeFileSync(path.join(root, "assets", "workbox-window.prod.es5-BBnX5xw4.js"), "//w\n");
    writeFileSync(path.join(root, "assets", "unhashed.js"), "//no hash\n");
    writeFileSync(path.join(root, "assets", "short-abc123.js"), "//6-character suffix\n");
    writeFileSync(path.join(root, "sw.js"), "self.addEventListener('install', () => {});\n");
    writeFileSync(path.join(root, "manifest.webmanifest"), '{"name":"t"}\n');
    writeFileSync(path.join(root, "workbox-5f44db27.js"), "//root workbox\n");
    writeFileSync(path.join(root, "icons", "icon-192.png"), Buffer.from([0x89, 0x50]));
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.each([
    "/assets/index-ChGcAMMt.js",
    "/assets/index-C3cRfBK9.css",
    "/assets/inter-latin-wght-normal-Dx4kXJAl.woff2",
    "/assets/workbox-window.prod.es5-BBnX5xw4.js",
  ])("%s (content-hashed) is cached long-term and immutable", async (assetPath) => {
    const response = await request(createApp({ frontendDistPath: root })).get(assetPath);
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe(HASHED_ASSET_CACHE_CONTROL);
    expect(HASHED_ASSET_CACHE_CONTROL).toBe("public, max-age=31536000, immutable");
  });

  it.each([
    ["service worker", "/sw.js"],
    ["web app manifest", "/manifest.webmanifest"],
    ["HTML shell", "/"],
    ["SPA route", "/trips"],
    ["icon", "/icons/icon-192.png"],
    ["root-level Workbox runtime", "/workbox-5f44db27.js"],
    ["unhashed asset", "/assets/unhashed.js"],
    ["asset without an 8-character hash", "/assets/short-abc123.js"],
  ])("%s (%s) is not marked long-term or immutable", async (_label, assetPath) => {
    const response = await request(createApp({ frontendDistPath: root })).get(assetPath);
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"] ?? "").not.toMatch(/immutable|max-age=31536000/);
  });

  it("API, health, and the shared-trip page keep their own caching", async () => {
    const app = createApp({ frontendDistPath: root });
    const api = await request(app).get("/api/v1/no-such-route");
    expect(api.status).toBe(404);
    expect(api.headers["cache-control"] ?? "").not.toMatch(/immutable/);
    const health = await request(app).get("/health");
    expect(health.headers["cache-control"] ?? "").not.toMatch(/immutable/);
    const shared = await request(app).get("/shared/trips/some-token");
    expect(shared.headers["cache-control"]).toMatch(/no-store/);
    expect(shared.headers["cache-control"]).not.toMatch(/immutable/);
  });

  it("a missing hashed-looking asset is still the JSON 404 (no caching header added)", async () => {
    const response = await request(createApp({ frontendDistPath: root })).get(
      "/assets/missing-AAAAAAAA.js",
    );
    expect(response.status).toBe(404);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.headers["cache-control"] ?? "").not.toMatch(/immutable/);
  });
});
