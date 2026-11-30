import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MapContainerProps, TileLayerProps } from "react-leaflet";
import { describe, expect, it, vi } from "vitest";
import {
  TILE_ATTRIBUTION,
  TILE_URL,
  TENNESSEE_BOUNDS,
  USGS_IMAGERY_ATTRIBUTION,
  USGS_IMAGERY_URL,
  USGS_TOPO_ATTRIBUTION,
  USGS_TOPO_URL,
} from "./tile-config";
import { LandmarkMap } from "./LandmarkMap";

// react-leaflet's real MapContainer/TileLayer need actual DOM layout
// (getBoundingClientRect, etc.) that jsdom doesn't provide — mocked here to
// assert the props this component passes, per the project's testing
// approach for map components (see M02-T02 planning).
vi.mock("react-leaflet", () => ({
  // For PopupOpenReporter (shown with the selector): a map that never opens a popup here.
  useMap: () => ({ on: () => undefined, off: () => undefined }),
  MapContainer: (props: MapContainerProps) => (
    <div
      data-testid="map-container"
      data-bounds={JSON.stringify(props.bounds)}
      data-center={JSON.stringify(props.center)}
      data-zoom={String(props.zoom)}
      data-scroll-wheel-zoom={String(props.scrollWheelZoom)}
      className={props.className}
    >
      {props.children}
    </div>
  ),
  TileLayer: (props: TileLayerProps) => (
    <div
      data-testid="tile-layer"
      data-url={props.url}
      data-attribution={props.attribution}
      data-max-native-zoom={String(props.maxNativeZoom)}
      data-max-zoom={String(props.maxZoom)}
    >
      <button type="button" onClick={() => props.eventHandlers?.tileerror?.(null as never)}>
        simulate tile error
      </button>
    </div>
  ),
}));

describe("LandmarkMap", () => {
  it("configures the discovery map with the Tennessee bounds, mouse-wheel zoom (M07-MAP), and the USGS Topographic tiles by default", () => {
    render(<LandmarkMap />);

    const mapContainer = screen.getByTestId("map-container");
    expect(mapContainer).toHaveAttribute("data-bounds", JSON.stringify(TENNESSEE_BOUNDS));
    expect(mapContainer).toHaveAttribute("data-scroll-wheel-zoom", "true");

    const tileLayer = screen.getByTestId("tile-layer");
    expect(tileLayer).toHaveAttribute("data-url", USGS_TOPO_URL);
    expect(tileLayer).toHaveAttribute("data-attribution", USGS_TOPO_ATTRIBUTION);
    expect(tileLayer).toHaveAttribute("data-max-native-zoom", "16");
    expect(tileLayer).toHaveAttribute("data-max-zoom", "18");
  });

  it("an explicit Street basemap uses the configured Street tiles, without a native-zoom cap", () => {
    render(<LandmarkMap basemap="street" />);
    const tileLayer = screen.getByTestId("tile-layer");
    expect(tileLayer).toHaveAttribute("data-url", TILE_URL);
    expect(tileLayer).toHaveAttribute("data-attribution", TILE_ATTRIBUTION);
    expect(tileLayer).toHaveAttribute("data-max-native-zoom", "undefined");
    expect(tileLayer).toHaveAttribute("data-max-zoom", "18");
  });

  it.each([
    ["imagery", USGS_IMAGERY_URL, USGS_IMAGERY_ATTRIBUTION],
    ["topo", USGS_TOPO_URL, USGS_TOPO_ATTRIBUTION],
  ] as const)(
    "renders exactly ONE tile layer for the %s basemap, with its own attribution and native zoom 16",
    (basemap, url, attribution) => {
      render(<LandmarkMap basemap={basemap} />);
      const layers = screen.getAllByTestId("tile-layer");
      expect(layers).toHaveLength(1);
      expect(layers[0]).toHaveAttribute("data-url", url);
      expect(layers[0]).toHaveAttribute("data-attribution", attribution);
      expect(layers[0]).toHaveAttribute("data-max-native-zoom", "16");
      expect(layers[0]).toHaveAttribute("data-max-zoom", "18");
    },
  );

  it("shows the Map style selector only when a change handler is given, and reports the choice", async () => {
    const { rerender } = render(<LandmarkMap />);
    expect(screen.queryByRole("group", { name: "Map style" })).not.toBeInTheDocument();

    const onBasemapChange = vi.fn();
    rerender(<LandmarkMap basemap="street" onBasemapChange={onBasemapChange} />);
    const group = screen.getByRole("group", { name: "Map style" });
    expect(screen.getByRole("radio", { name: "Street" })).toBeChecked();
    expect(group).toHaveTextContent("Satellite / Aerial");
    await userEvent.click(screen.getByRole("radio", { name: "Topographic" }));
    expect(onBasemapChange).toHaveBeenCalledWith("topo");

    // Switching re-renders the SAME map container (position and markers are kept).
    const container = screen.getByTestId("map-container");
    rerender(<LandmarkMap basemap="topo" onBasemapChange={onBasemapChange} />);
    expect(screen.getByTestId("map-container")).toBe(container);
    expect(screen.getByRole("radio", { name: "Topographic" })).toBeChecked();
    expect(screen.getByTestId("tile-layer")).toHaveAttribute("data-url", USGS_TOPO_URL);
  });

  it("exposes an accessible region name for the map, without an application role", () => {
    render(<LandmarkMap />);

    expect(
      screen.getByRole("region", { name: /map of tennessee natural landmarks/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("application")).not.toBeInTheDocument();
  });

  it("shows a nonblocking status message only after enough tile errors, and never an alert", async () => {
    render(<LandmarkMap />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: /simulate tile error/i });
    await userEvent.click(trigger);
    await userEvent.click(trigger);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await userEvent.click(trigger);
    expect(screen.getByRole("status")).toHaveTextContent(/having trouble loading/i);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses a restored viewport's center/zoom instead of the Tennessee bounds fit, when one is provided (M02-T07)", () => {
    render(<LandmarkMap initialViewport={{ center: [35.9, -85.1], zoom: 9 }} />);

    const mapContainer = screen.getByTestId("map-container");
    expect(mapContainer).toHaveAttribute("data-center", JSON.stringify([35.9, -85.1]));
    expect(mapContainer).toHaveAttribute("data-zoom", "9");
    expect(mapContainer).not.toHaveAttribute("data-bounds", JSON.stringify(TENNESSEE_BOUNDS));
  });

  it("shows a decorative, non-interactive center crosshair only when requested", () => {
    const { rerender } = render(<LandmarkMap />);
    expect(document.querySelector('[aria-hidden="true"]')).not.toBeInTheDocument();

    rerender(<LandmarkMap showCenterCrosshair />);
    const crosshair = document.querySelector('[aria-hidden="true"]');
    expect(crosshair).toBeInTheDocument();
  });
});
