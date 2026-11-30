import { act, render, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { useBasemapUrlParam, withBasemapParam } from "./basemapUrl";
import type { BasemapId } from "./tile-config";

describe("withBasemapParam", () => {
  it("writes street and imagery, omits the Topographic default, and keeps every other parameter", () => {
    const prev = new URLSearchParams("q=Falls&basemap=imagery&zoom=9");
    expect(withBasemapParam(prev, "street").toString()).toBe("q=Falls&basemap=street&zoom=9");
    expect(withBasemapParam(prev, "topo").toString()).toBe("q=Falls&zoom=9");
    expect(withBasemapParam(new URLSearchParams(), "imagery").toString()).toBe("basemap=imagery");
    expect(prev.toString()).toBe("q=Falls&basemap=imagery&zoom=9"); // not mutated
  });
});

describe("useBasemapUrlParam (profile and trip pages)", () => {
  let latest: [BasemapId, (b: BasemapId) => void] | null = null;
  function Probe() {
    latest = useBasemapUrlParam();
    return null;
  }

  function setup(initial: { pathname: string; search?: string; state?: unknown }) {
    const router = createMemoryRouter(
      [
        { path: "/shared/trips/:shareToken", element: <Probe /> },
        { path: "/landmarks/:id", element: <Probe /> },
      ],
      { initialEntries: [initial] },
    );
    render(<RouterProvider router={router} />);
    return router;
  }

  it("is Topographic without a parameter, reads explicit values, and falls back to Topographic for unknown ones", () => {
    setup({ pathname: "/landmarks/a" });
    expect(latest![0]).toBe("topo");
    setup({ pathname: "/landmarks/a", search: "?basemap=street" });
    expect(latest![0]).toBe("street");
    setup({ pathname: "/landmarks/a", search: "?basemap=bogus" });
    expect(latest![0]).toBe("topo");
  });

  it("replaces the entry, keeping the path (a share token), other parameters, and the history state", async () => {
    const router = setup({
      pathname: "/shared/trips/TOKEN_abc-123",
      search: "?keep=1",
      state: { fromDiscovery: true },
    });
    const before = router.state.location;
    act(() => latest![1]("imagery"));
    await waitFor(() => expect(latest![0]).toBe("imagery"));
    const after = router.state.location;
    expect(router.state.historyAction).toBe("REPLACE");
    expect(after.pathname).toBe("/shared/trips/TOKEN_abc-123");
    expect(after.search).toBe("?keep=1&basemap=imagery");
    expect(after.state).toEqual({ fromDiscovery: true });
    expect(after.key).not.toBe(before.key);

    act(() => latest![1]("topo"));
    await waitFor(() => expect(router.state.location.search).toBe("?keep=1"));
    expect(latest![0]).toBe("topo");
    expect(router.state.location.state).toEqual({ fromDiscovery: true });
  });
});
