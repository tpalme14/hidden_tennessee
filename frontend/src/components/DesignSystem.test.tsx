import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandEmblem } from "./BrandEmblem";
import { CATEGORY_SLUGS, CategoryIcon } from "./CategoryIcon";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { Icon } from "./Icon";
import { LoadingState } from "./LoadingState";

/** M07-T03 Increment 1 — the shared design-system pieces are decorative where they should be. */
describe("design system components", () => {
  it("Icon and BrandEmblem are hidden from assistive technology and not focusable", () => {
    const { container } = render(
      <>
        <Icon name="discover" />
        <BrandEmblem />
      </>,
    );
    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(2);
    for (const svg of svgs) {
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("focusable", "false");
    }
  });

  it("CategoryIcon covers all eight approved categories and falls back to 'other'", () => {
    expect([...CATEGORY_SLUGS].sort()).toEqual(
      ["arch", "bald", "falls", "lake", "other", "peak", "rock", "sink"].sort(),
    );
    const { container } = render(
      <>
        <CategoryIcon category="falls" />
        <CategoryIcon category="not-a-category" size="lg" />
      </>,
    );
    const tiles = container.querySelectorAll("[data-category]");
    expect([...tiles].map((t) => t.getAttribute("data-category"))).toEqual(["falls", "other"]);
    for (const tile of tiles) expect(tile).toHaveAttribute("aria-hidden", "true");
  });

  it("the shared states keep their roles and text; their icons add no accessible text", () => {
    render(
      <>
        <LoadingState label="Searching…" />
        <EmptyState message="No landmarks found." />
        <ErrorState message="Couldn't load." onRetry={() => undefined} />
      </>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(/^Searching…$/);
    expect(screen.getByText("No landmarks found.")).toBeInTheDocument();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/^Couldn't load\.Try again$/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
