import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  isPrivatePropertyLabel,
  isUncertainLocationName,
  LandmarkSourceNotice,
  PRIVATE_PROPERTY_NOTICE,
  UNCERTAIN_LOCATION_NOTICE,
  VISITOR_GUIDANCE,
  VISITOR_GUIDANCE_POINTS,
} from "./LandmarkSourceNotice";

/** Trusted-source classification (ADR-015, 2026-11-27): attribution and visitor guidance. */
describe("LandmarkSourceNotice", () => {
  it("recognises the source's private label (any case, trimmed) and nothing else", () => {
    expect(isPrivatePropertyLabel("private")).toBe(true);
    expect(isPrivatePropertyLabel(" Private ")).toBe(true);
    for (const other of [null, undefined, "", "cnf", "state park", "privately owned"]) {
      expect(isPrivatePropertyLabel(other)).toBe(false);
    }
  });

  it("treats a '?' in the source name as an uncertain location", () => {
    expect(isUncertainLocationName("Travis Arch?")).toBe(true);
    expect(isUncertainLocationName("Laurel Fork Arch? 6x2")).toBe(true);
    expect(isUncertainLocationName("Coal Creek Arches 4x5")).toBe(false);
  });

  it("always shows the guidance (approximate, difficult or unsafe, landowner permission) and the attribution", () => {
    render(<LandmarkSourceNotice displayName="Coal Creek Arches" accessLabel={null} />);
    // M07-T03: the same guidance, one point per list item.
    expect(VISITOR_GUIDANCE_POINTS.join(" ")).toBe(VISITOR_GUIDANCE);
    for (const point of VISITOR_GUIDANCE_POINTS) {
      expect(screen.getByText(point)).toBeVisible();
    }
    expect(screen.queryByText(PRIVATE_PROPERTY_NOTICE)).toBeNull();
    expect(screen.queryByText(UNCERTAIN_LOCATION_NOTICE)).toBeNull();
    const link = screen.getByRole("link", { name: "Tennessee Landforms" });
    expect(link).toHaveAttribute("href", "https://tnlandforms.us/landforms/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(screen.getByRole("region", { name: "Location source and access" })).toHaveTextContent(
      "compiled by Tom Dunigan",
    );
  });

  it("adds both landmark-specific notices when the fields call for them", () => {
    render(<LandmarkSourceNotice displayName="Travis Arch?" accessLabel="private" />);
    expect(screen.getByText(PRIVATE_PROPERTY_NOTICE)).toBeVisible();
    expect(screen.getByText(UNCERTAIN_LOCATION_NOTICE)).toBeVisible();
  });
});
