import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfflineLandmarkPage } from "../routes/OfflineLandmarkPage";
import { OfflineTripPage } from "../routes/OfflineTripPage";
import {
  availableLandmark,
  fakeAccount,
  LM,
  renderWithAccount,
  savedTrip,
  TRIP,
} from "./offlineTestContext";
import type { MapImageView } from "./snapshots";

/**
 * M07-MAP — the offline views' static overview image (Specification 6 §7.5,
 * AC-42/43): a plain image with a text alternative and the visible USGS
 * attribution, or a plain statement that none is stored. Never a map
 * (no Leaflet container) and never "download" wording (AC-30).
 */

const image: MapImageView = {
  bytes: new Uint8Array([0xff, 0xd8, 0xff]).buffer,
  mediaType: "image/jpeg",
  width: 640,
  height: 400,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubObjectUrls() {
  const create = vi.fn(() => "blob:overview-1");
  const revoke = vi.fn();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
  return { create, revoke };
}

describe("OfflineMapImage in the offline views", () => {
  it("a saved landmark shows its overview image with a text alternative and the USGS attribution", async () => {
    const urls = stubObjectUrls();
    const getMapImage = vi.fn(() => Promise.resolve(image));
    const { value, view } = fakeAccount({}, { getMapImage });
    view.apply({ landmarks: [[LM, availableLandmark()]] });
    const { unmount } = render(
      renderWithAccount(<OfflineLandmarkPage />, value, {
        path: `/offline/landmarks/${LM}`,
        route: "/offline/landmarks/:id",
      }),
    );
    const img = await screen.findByRole("img", {
      name: "Topographic overview of the area around Saved Falls, with its saved location marked.",
    });
    expect(img).toHaveAttribute("src", "blob:overview-1");
    expect(screen.getByText("Map: U.S. Geological Survey, The National Map")).toBeInTheDocument();
    expect(getMapImage).toHaveBeenCalledWith("landmark", LM);
    expect(document.querySelector(".leaflet-container")).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /download|offline map|map region|save (the )?map|tiles/i,
    );
    unmount();
    expect(urls.revoke).toHaveBeenCalledWith("blob:overview-1");
  });

  it("without a stored image, the copy is still complete and says no overview image is stored", async () => {
    const { value, view } = fakeAccount({}, { getMapImage: vi.fn(() => Promise.resolve(null)) });
    view.apply({ landmarks: [[LM, availableLandmark()]] });
    render(
      renderWithAccount(<OfflineLandmarkPage />, value, {
        path: `/offline/landmarks/${LM}`,
        route: "/offline/landmarks/:id",
      }),
    );
    expect(
      await screen.findByText("No topographic overview image is stored with this copy."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Latitude 36.123456, longitude -84.654321/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("a saved trip shows its image; re-publishing the entry (a late image) reads it again", async () => {
    stubObjectUrls();
    const getMapImage = vi.fn(() => Promise.resolve<MapImageView | null>(null));
    const { value, view } = fakeAccount({}, { getMapImage });
    view.apply({ trips: [[TRIP, savedTrip()]] });
    render(
      renderWithAccount(<OfflineTripPage />, value, {
        path: `/offline/trips/${TRIP}`,
        route: "/offline/trips/:tripId",
      }),
    );
    await screen.findByText("No topographic overview image is stored with this copy.");
    getMapImage.mockResolvedValue(image);
    view.apply({ trips: [[TRIP, savedTrip()]] }); // the image commit re-publishes the same entry
    expect(
      await screen.findByRole("img", {
        name: "Topographic overview of Weekend trip, with its available stops marked by their stop numbers.",
      }),
    ).toBeInTheDocument();
    await waitFor(() => expect(getMapImage).toHaveBeenCalledTimes(2));
    expect(getMapImage).toHaveBeenCalledWith("trip", TRIP);
  });

  it("a trip with no available stops shows no overview image at all", () => {
    const getMapImage = vi.fn(() => Promise.resolve(image));
    const { value, view } = fakeAccount({}, { getMapImage });
    const entry = savedTrip({ invalidated: true });
    if (entry.status !== "ok" || entry.record.status !== "available") throw new Error("fixture");
    entry.record.stops = entry.record.stops.filter((s) => !s.is_available);
    view.apply({ trips: [[TRIP, entry]] });
    render(
      renderWithAccount(<OfflineTripPage />, value, {
        path: `/offline/trips/${TRIP}`,
        route: "/offline/trips/:tripId",
      }),
    );
    expect(getMapImage).not.toHaveBeenCalled();
  });
});
