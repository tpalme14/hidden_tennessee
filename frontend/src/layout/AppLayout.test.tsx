import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue, type SessionState } from "../auth/session";
import { TEST_USER } from "../auth/testFixtures";
import { AppLayout } from "./AppLayout";

/**
 * M03-T06 Increment 5 (K6) — the "My Favorites" link in the primary
 * navigation appears for a VERIFIED signed-in user only. M05-T06 Increment 2
 * adds "My Trips" after it under the same rule.
 */

function renderShell(session: SessionState, path = "/") {
  const auth: AuthContextValue = {
    session,
    checking: false,
    refresh: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
  };
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<p>Discovery content</p>} />
            <Route path="favorites" element={<p>Favorites content</p>} />
            <Route path="trips" element={<p>My Trips content</p>} />
            <Route path="trips/:tripId" element={<p>Trip content</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

const primaryNav = () => screen.getByRole("navigation", { name: "Primary" });

describe("AppLayout — Hidden Tennessee branding (M07-T03 Increment 1)", () => {
  it("names the application in the level-1 heading, with the tagline and decorative emblem", () => {
    renderShell({ status: "anonymous" });
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("heading", { level: 1 })).toHaveTextContent(
      /^Hidden Tennessee$/,
    );
    expect(within(banner).getByText("A natural landmarks explorer")).toBeInTheDocument();
    const emblem = within(banner).getByTestId("brand-emblem");
    expect(emblem).toHaveAttribute("aria-hidden", "true");
    expect(emblem).toHaveAttribute("focusable", "false");
  });

  it("navigation icons are decorative: link names are exactly the visible labels", () => {
    renderShell({ status: "authenticated", user: TEST_USER });
    const links = within(primaryNav()).getAllByRole("link");
    for (const link of links) {
      const icon = link.querySelector("svg");
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/",
      "/favorites",
      "/trips",
      "/offline",
    ]);
  });

  it("ends with a footer crediting the landmark source, after <main>", () => {
    renderShell({ status: "anonymous" });
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(
      "landmark locations courtesy of Tennessee Landforms, compiled by Tom Dunigan.",
    );
    expect(
      screen.getByRole("main").compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(footer).queryAllByRole("link")).toHaveLength(0);
  });
});

describe("AppLayout — notices (M06-T02 Increment 4a)", () => {
  it("places the update notice after the connectivity banner and before <main>, adding no live region and no control by default", () => {
    renderShell({ status: "anonymous" });
    const banner = document.querySelector("[data-connectivity-banner]")!;
    const notice = document.querySelector("[data-update-notice]")!;
    const main = screen.getByRole("main");
    expect(banner.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notice.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notice.querySelectorAll("[aria-live], button")).toHaveLength(0);
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(0);
  });
});

// M07-T03 Increment 4 (developer decision): the application offers no
// installation control or guidance of its own; installation is left to the
// browser. The header ends with the account area.
describe("AppLayout — no application-provided installation affordance", () => {
  it.each([
    ["anonymous", { status: "anonymous" } as const],
    ["signed in", { status: "authenticated", user: TEST_USER } as const],
  ])("%s: no install control or guidance; the header ends with the account area", (_l, session) => {
    renderShell(session);
    const header = screen.getByRole("banner");
    expect(screen.queryByRole("button", { name: /install/i })).toBeNull();
    expect(screen.queryByText(/install this app/i)).toBeNull();
    expect(document.querySelector("[data-install-affordance]")).toBeNull();
    expect(header.lastElementChild).toContainElement(
      within(header).getByRole("navigation", { name: "Account" }),
    );
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const banner = document.querySelector("[data-connectivity-banner]")!;
    expect(header.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });
});

describe("AppLayout — My Favorites navigation", () => {
  it("signed in: Discover then My Favorites, linking to /favorites", async () => {
    renderShell({ status: "authenticated", user: TEST_USER });
    const links = within(primaryNav()).getAllByRole("link");
    // M06-T03 3e adds the offline library link for signed-in visitors.
    expect(links.map((l) => l.textContent)).toEqual([
      "Discover",
      "Favorites",
      "Trips",
      "Offline library",
    ]);
    expect(links[1]).toHaveAttribute("href", "/favorites");
    await userEvent.click(links[1]!);
    expect(screen.getByText("Favorites content")).toBeInTheDocument();
    expect(within(primaryNav()).getByRole("link", { name: "Favorites" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it.each<[string, SessionState]>([
    ["loading", { status: "loading" }],
    ["anonymous", { status: "anonymous" }],
    ["unavailable", { status: "unavailable", retry: () => Promise.resolve() }],
  ])("%s: no My Favorites link", (_label, session) => {
    renderShell(session);
    expect(
      within(primaryNav())
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Discover"]);
  });
});

describe("AppLayout — My Trips navigation (M05-T06 Increment 2)", () => {
  it("signed in: My Trips follows My Favorites and links to /trips", async () => {
    renderShell({ status: "authenticated", user: TEST_USER });
    const link = within(primaryNav()).getByRole("link", { name: "Trips" });
    expect(link).toHaveAttribute("href", "/trips");
    expect(link).not.toHaveAttribute("aria-current");
    await userEvent.click(link);
    expect(screen.getByText("My Trips content")).toBeInTheDocument();
    expect(within(primaryNav()).getByRole("link", { name: "Trips" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("is current on /trips (direct navigation) but not on a trip page", () => {
    renderShell({ status: "authenticated", user: TEST_USER }, "/trips?page=2");
    expect(within(primaryNav()).getByRole("link", { name: "Trips" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("is not current on a trip's own page", () => {
    renderShell(
      { status: "authenticated", user: TEST_USER },
      "/trips/0f8fad5b-d9cb-469f-a165-70867728950e",
    );
    expect(screen.getByText("Trip content")).toBeInTheDocument();
    expect(within(primaryNav()).getByRole("link", { name: "Trips" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it.each<[string, SessionState]>([
    ["loading", { status: "loading" }],
    ["anonymous", { status: "anonymous" }],
    ["unavailable", { status: "unavailable", retry: () => Promise.resolve() }],
  ])("%s: no My Trips link", (_label, session) => {
    renderShell(session, "/trips");
    expect(within(primaryNav()).queryByRole("link", { name: "Trips" })).toBeNull();
  });
});
