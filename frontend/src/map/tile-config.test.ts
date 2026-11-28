import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TILE_ATTRIBUTION,
  DEFAULT_TILE_URL,
  TILE_ATTRIBUTION,
  TILE_URL,
  resolveTileConfig,
} from "./tile-config";

/**
 * M07-T05 (developer decision Z9; ADR-004 amendment 2026-11-28): the online
 * map uses the OpenStreetMap standard tile service by default, and a narrow,
 * validated build-time setting may name another raster provider. Invalid
 * settings fall back to the defaults, so attribution and HTTPS can't be lost.
 */

const STADIA_URL = "https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.png";
const STADIA_ATTRIBUTION =
  '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

describe("tile configuration", () => {
  afterEach(() => vi.restoreAllMocks());

  it("defaults to the OSM policy's canonical single-host HTTPS URL with OSM attribution", () => {
    expect(DEFAULT_TILE_URL).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
    expect(DEFAULT_TILE_ATTRIBUTION).toContain("https://www.openstreetmap.org/copyright");
    expect(DEFAULT_TILE_ATTRIBUTION).toContain("OpenStreetMap</a> contributors");
    // No build-time setting in the test environment: the app uses the defaults.
    expect(TILE_URL).toBe(DEFAULT_TILE_URL);
    expect(TILE_ATTRIBUTION).toBe(DEFAULT_TILE_ATTRIBUTION);
    expect(resolveTileConfig({})).toEqual({
      url: DEFAULT_TILE_URL,
      attribution: DEFAULT_TILE_ATTRIBUTION,
    });
  });

  it("accepts a valid alternative provider (the documented Stadia fallback) set at build time", () => {
    expect(
      resolveTileConfig({ VITE_TILE_URL: STADIA_URL, VITE_TILE_ATTRIBUTION: STADIA_ATTRIBUTION }),
    ).toEqual({
      url: STADIA_URL,
      attribution: STADIA_ATTRIBUTION,
    });
  });

  it.each([
    ["plain HTTP", "http://tile.example.com/{z}/{x}/{y}.png", STADIA_ATTRIBUTION],
    ["missing {y}", "https://tile.example.com/{z}/{x}.png", STADIA_ATTRIBUTION],
    [
      "unknown placeholder",
      "https://tile.example.com/{z}/{x}/{y}.png?key={apikey}",
      STADIA_ATTRIBUTION,
    ],
    ["javascript URL", "javascript:alert(1)//{z}/{x}/{y}", STADIA_ATTRIBUTION],
    ["only a URL", STADIA_URL, undefined],
    ["only an attribution", undefined, STADIA_ATTRIBUTION],
    ["attribution without OpenStreetMap credit", STADIA_URL, "&copy; Some Provider"],
    ["attribution with a script", STADIA_URL, "<script>x()</script> OpenStreetMap"],
    [
      "attribution with an event handler",
      STADIA_URL,
      '<a href="https://a.example" onclick="x()">OpenStreetMap</a>',
    ],
    ["attribution with an HTTP link", STADIA_URL, '<a href="http://osm.example">OpenStreetMap</a>'],
    [
      "attribution with a javascript link",
      STADIA_URL,
      '<a href="javascript:x()">OpenStreetMap</a>',
    ],
  ])("rejects %s and falls back to the OSM defaults", (_label, url, attribution) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveTileConfig({ VITE_TILE_URL: url, VITE_TILE_ATTRIBUTION: attribution })).toEqual({
      url: DEFAULT_TILE_URL,
      attribution: DEFAULT_TILE_ATTRIBUTION,
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
