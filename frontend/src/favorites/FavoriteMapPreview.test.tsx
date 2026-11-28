import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FavoriteMapPreview, FavoritePreviewFallback, PREVIEW_ZOOM } from "./FavoriteMapPreview";

/**
 * M07-T03 Increment 2 (developer decision D3): the Favorites map preview is
 * lazy, inert, and decorative. Real Leaflet runs in jsdom here (no tiles are
 * fetched: jsdom does not load images).
 */

type Callback = (entries: Array<{ isIntersecting: boolean }>) => void;

function stubIntersectionObserver() {
  const observers: Array<{ callback: Callback; disconnect: ReturnType<typeof vi.fn> }> = [];
  class FakeObserver {
    callback: Callback;
    disconnect = vi.fn();
    constructor(callback: Callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe() {}
    unobserve() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return observers;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FavoriteMapPreview", () => {
  it("shows only the category fallback when IntersectionObserver is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<FavoriteMapPreview latitude={35.6} longitude={-83.5} category="falls" />);
    const preview = screen.getByTestId("favorite-map-preview");
    expect(preview).toHaveAttribute("data-state", "fallback");
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(preview.querySelector("[data-category='falls']")).not.toBeNull();
    expect(document.querySelector(".leaflet-container")).toBeNull();
  });

  it("mounts no map until the preview is near the viewport", () => {
    const observers = stubIntersectionObserver();
    render(<FavoriteMapPreview latitude={35.6} longitude={-83.5} category="falls" />);
    expect(screen.getByTestId("favorite-map-preview")).toHaveAttribute("data-state", "fallback");
    expect(document.querySelector(".leaflet-container")).toBeNull();

    act(() => observers[0]!.callback([{ isIntersecting: false }]));
    expect(document.querySelector(".leaflet-container")).toBeNull();
  });

  it("once visible: an inert map — no controls, links, focusable elements, or interaction handlers", () => {
    const observers = stubIntersectionObserver();
    render(<FavoriteMapPreview latitude={35.6} longitude={-83.5} category="arch" />);
    act(() => observers[0]!.callback([{ isIntersecting: true }]));

    const preview = screen.getByTestId("favorite-map-preview");
    expect(preview).toHaveAttribute("data-state", "map");
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(observers[0]!.disconnect).toHaveBeenCalled();

    const container = preview.querySelector(".leaflet-container");
    expect(container).not.toBeNull();
    expect(container).not.toHaveAttribute("tabindex");
    expect(preview.querySelector("a, button, input, [tabindex]")).toBeNull();
    expect(preview.querySelector(".leaflet-control-zoom")).toBeNull();
    expect(preview.querySelector(".leaflet-control-attribution")).toBeNull();
    // One category marker, not interactive.
    const markers = preview.querySelectorAll(".leaflet-marker-icon");
    expect(markers).toHaveLength(1);
    expect(markers[0]).not.toHaveClass("leaflet-interactive");
    expect(preview).toHaveTextContent("© OpenStreetMap");
    expect(PREVIEW_ZOOM).toBe(12);
  });

  it("the fallback-only variant shows a category tile and never a map", () => {
    render(<FavoritePreviewFallback />);
    const preview = screen.getByTestId("favorite-map-preview");
    expect(preview.querySelector("[data-category='other']")).not.toBeNull();
    expect(document.querySelector(".leaflet-container")).toBeNull();
  });
});
