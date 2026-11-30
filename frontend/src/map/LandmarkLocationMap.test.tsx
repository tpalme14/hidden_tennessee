import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CircleMarkerProps, MapContainerProps, TileLayerProps } from "react-leaflet";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-leaflet", () => ({
  MapContainer: (props: MapContainerProps) => (
    <div
      data-testid="map-container"
      data-center={JSON.stringify(props.center)}
      data-zoom={props.zoom}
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
    />
  ),
  CircleMarker: (props: CircleMarkerProps) => (
    <div data-testid="circle-marker" data-center={JSON.stringify(props.center)} />
  ),
}));

const { LandmarkLocationMap } = await import("./LandmarkLocationMap");
const {
  TILE_ATTRIBUTION,
  TILE_URL,
  USGS_IMAGERY_ATTRIBUTION,
  USGS_TOPO_ATTRIBUTION,
  USGS_TOPO_URL,
} = await import("./tile-config");

describe("LandmarkLocationMap", () => {
  it("defaults to ONE USGS Topographic tile layer with its attribution and native zoom 16, zooms with the wheel, and shows no selector without a handler", () => {
    render(
      <LandmarkLocationMap
        latitude={36.2}
        longitude={-84.1}
        category="arch"
        displayName="Public Arch"
      />,
    );
    const layers = screen.getAllByTestId("tile-layer");
    expect(layers).toHaveLength(1);
    expect(layers[0]).toHaveAttribute("data-url", USGS_TOPO_URL);
    expect(layers[0]).toHaveAttribute("data-attribution", USGS_TOPO_ATTRIBUTION);
    expect(layers[0]).toHaveAttribute("data-max-native-zoom", "16");
    expect(layers[0]).toHaveAttribute("data-max-zoom", "18");
    expect(screen.getByTestId("map-container")).toHaveAttribute("data-scroll-wheel-zoom", "true");
    expect(screen.queryByRole("group", { name: "Map style" })).not.toBeInTheDocument();
  });

  it("with a handler, shows the shared Map style selector; a switch changes only the tile layer", async () => {
    const onBasemapChange = vi.fn();
    const props = {
      latitude: 36.2,
      longitude: -84.1,
      category: "arch",
      displayName: "Public Arch",
      onBasemapChange,
    };
    const { rerender } = render(<LandmarkLocationMap {...props} basemap="topo" />);
    const group = screen.getByRole("group", { name: "Map style" });
    expect(within(group).getByRole("radio", { name: "Topographic" })).toBeChecked();
    await userEvent.click(within(group).getByRole("radio", { name: "Street" }));
    expect(onBasemapChange).toHaveBeenCalledWith("street");

    const container = screen.getByTestId("map-container");
    rerender(<LandmarkLocationMap {...props} basemap="street" />);
    expect(screen.getByTestId("map-container")).toBe(container);
    expect(screen.getByTestId("circle-marker")).toBeInTheDocument();
    expect(screen.getByTestId("tile-layer")).toHaveAttribute("data-url", TILE_URL);
    expect(screen.getByTestId("tile-layer")).toHaveAttribute("data-attribution", TILE_ATTRIBUTION);
    rerender(<LandmarkLocationMap {...props} basemap="imagery" />);
    expect(screen.getByTestId("tile-layer")).toHaveAttribute(
      "data-attribution",
      USGS_IMAGERY_ATTRIBUTION,
    );
  });

  it("centers the map and marker on the given coordinates, at a fixed single-point zoom", () => {
    render(
      <LandmarkLocationMap
        latitude={36.2}
        longitude={-84.1}
        category="arch"
        displayName="Public Arch"
      />,
    );

    const map = screen.getByTestId("map-container");
    expect(map).toHaveAttribute("data-center", JSON.stringify([36.2, -84.1]));
    expect(map).toHaveAttribute("data-zoom", "13");
    expect(screen.getByTestId("circle-marker")).toHaveAttribute(
      "data-center",
      JSON.stringify([36.2, -84.1]),
    );
  });

  it("exposes an accessible, landmark-specific region name", () => {
    render(
      <LandmarkLocationMap
        latitude={36.2}
        longitude={-84.1}
        category="arch"
        displayName="Public Arch"
      />,
    );

    expect(
      screen.getByRole("region", { name: /map showing the location of public arch/i }),
    ).toBeInTheDocument();
  });
});
