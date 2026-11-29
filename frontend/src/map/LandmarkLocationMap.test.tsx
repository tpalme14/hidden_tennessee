import { render, screen } from "@testing-library/react";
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
const { USGS_TOPO_ATTRIBUTION, USGS_TOPO_URL } = await import("./tile-config");

describe("LandmarkLocationMap", () => {
  it("uses ONE USGS Topographic tile layer with its attribution, native zoom 16, keeps wheel zoom off, and has no Map style selector", () => {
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
    expect(screen.getByTestId("map-container")).toHaveAttribute("data-scroll-wheel-zoom", "false");
    expect(screen.queryByRole("group", { name: "Map style" })).not.toBeInTheDocument();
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
