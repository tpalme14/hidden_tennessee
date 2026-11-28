import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TripStop } from "../api/trips";
import { connectivity, type RequestEvidence } from "../connectivity/connectivity";
import { ONLINE_ONLY_REASON } from "../connectivity/OnlineOnlyReason";
import type { TripStopControls } from "./TripStopItem";
import { TripStopList } from "./TripStopList";

/**
 * M07-T03 Increment 3 (decision D5): the owner's stop list shows ONE online-only
 * explanation for the whole list, associated with every stop's Move up, Move
 * down, and Remove control (aria-describedby), instead of the same sentence
 * under each stop. The refusal behaviour itself is unchanged
 * (TripStopItem.connectivity.test.tsx).
 */

function evidence(kind: RequestEvidence) {
  act(() => connectivity.reportOutcome(connectivity.beginRequest(), kind));
}

function stop(position: number, name: string): TripStop {
  return {
    id: `00000000-0000-4000-8000-00000000000${position}`,
    position,
    is_available: true,
    distance_from_previous_miles: position === 0 ? null : 1.5,
    landmark: {
      id: `11111111-1111-4111-8111-00000000000${position}`,
      display_name: name,
      category: "falls",
      latitude: 35.6,
      longitude: -83.5,
    },
  };
}
const STOPS = [stop(0, "Alpha Falls"), stop(1, "Beta Arch"), stop(2, "Gamma Bald")];

function renderList() {
  const onMove = vi.fn();
  const onRemove = vi.fn();
  render(
    <MemoryRouter>
      <TripStopList
        stops={STOPS}
        controlsFor={(_s, i): TripStopControls => ({
          isFirst: i === 0,
          isLast: i === STOPS.length - 1,
          busy: false,
          onMove,
          onRemove,
          setButtonRef: () => () => undefined,
          nearby: { onFind: vi.fn(), isOpen: false, panelId: "nearby" },
        })}
      />
    </MemoryRouter>,
  );
  return { onMove, onRemove };
}

beforeEach(() => evidence("response"));
afterEach(() => evidence("response"));

describe("TripStopList — one online-only notice for the list (D5)", () => {
  it("shows no notice while the server is reachable", () => {
    renderList();
    expect(screen.queryByText(ONLINE_ONLY_REASON)).toBeNull();
  });

  it("while unreachable: exactly one notice, outside the list items, describing every change control", async () => {
    const { onMove, onRemove } = renderList();
    evidence("network-failure");

    const reasons = screen.getAllByText(ONLINE_ONLY_REASON);
    expect(reasons).toHaveLength(1);
    const reason = reasons[0]!;
    expect(reason.closest("li")).toBeNull();
    expect(reason.id).not.toBe("");

    const list = screen.getByRole("list", { name: "Stops" });
    const changeControls = within(list).getAllByRole("button", {
      name: /^(Move up|Move down|Remove)/,
    });
    expect(changeControls).toHaveLength(9);
    for (const control of changeControls) {
      expect(control.getAttribute("aria-describedby")).toBe(reason.id);
      expect(control).toHaveAccessibleDescription(ONLINE_ONLY_REASON);
      expect(control).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(control);
    }
    expect(onMove).not.toHaveBeenCalled();
    expect(onRemove).not.toHaveBeenCalled();
    // Find nearby is read-only and is not described by the notice.
    for (const find of within(list).getAllByRole("button", { name: /^Find nearby/ })) {
      expect(find).not.toHaveAccessibleDescription(ONLINE_ONLY_REASON);
    }
  });

  it("a read-only list (no controls) shows no notice even while unreachable", () => {
    render(
      <MemoryRouter>
        <TripStopList stops={STOPS} />
      </MemoryRouter>,
    );
    evidence("network-failure");
    expect(screen.queryByText(ONLINE_ONLY_REASON)).toBeNull();
  });
});
