import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/utils";
import { tileConfig } from "../../lib/mapTiles";
import { GeoFields, geoDraftFrom, type GeoDraft } from "./GeoFields";
import type { PostOfficeStart } from "./MapPinpoint";
import type { PlaceType } from "../../api/types";

// Leaflet needs a real layout engine; the map reports the view the test sets instead
const view = { lat: 20.4626, lng: 85.8830, zoom: 18 };
const started = vi.fn();
vi.mock("./PinpointMap", () => ({
  default: ({ start, onCentre }: { start: unknown; onCentre: (v: typeof view) => void }) => {
    started(start);
    return (
      <button type="button" onClick={() => onCentre(view)}>
        fake map
      </button>
    );
  },
}));

const office: PostOfficeStart = { lat: 20.468512, lng: 85.879001, name: "Bajrakabari Road S.O", pincode: "753001" };
const osm = tileConfig(undefined, undefined);

function Harness({ initial = geoDraftFrom(null), placeType = "village", canPrivacy = true, withOffice = true }: { initial?: GeoDraft; placeType?: PlaceType; canPrivacy?: boolean; withOffice?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <GeoFields value={value} onChange={setValue} showErrors={false} canPrivacy={canPrivacy} office={withOffice ? office : null} placeType={placeType} />
      <output data-testid="draft">{JSON.stringify(value)}</output>
    </>
  );
}
const draft = () => JSON.parse(screen.getByTestId("draft").textContent!) as GeoDraft;

afterEach(() => {
  window.localStorage.clear();
  started.mockClear();
  view.zoom = 18;
});

describe("Find on map", () => {
  it("loads nothing from the map provider until the user agrees", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(screen.getByRole("button", { name: "Find on map" }));
    expect(screen.getByText(/tile\.openstreetmap\.org/)).toBeInTheDocument();
    expect(screen.getByText(/No names, PIN codes or family details are sent/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "fake map" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show street map" }));
    expect(await screen.findByRole("button", { name: "fake map" })).toBeInTheDocument();
    // remembered in this browser, and withdrawable
    expect(window.localStorage.getItem("vsh.mapTilesConsent")).toBe(osm!.origin);
    await user.click(screen.getByRole("button", { name: "Stop showing the street map" }));
    expect(screen.queryByRole("button", { name: "fake map" })).toBeNull();
    expect(window.localStorage.getItem("vsh.mapTilesConsent")).toBeNull();
  });

  it("starts at the chosen post office and takes the centre as an exact point at street level", async () => {
    window.localStorage.setItem("vsh.mapTilesConsent", osm!.origin);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    expect(screen.getByText(/That is the post office's location, not necessarily your village or house/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Find on map" }));
    await user.click(await screen.findByRole("button", { name: "fake map" }));
    expect(started).toHaveBeenCalledWith({ lat: office.lat, lng: office.lng, zoom: 15 });
    expect(screen.getByText(/street level: will be saved as exact/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use this point" }));
    expect(draft()).toMatchObject({ latitude: "20.462600", longitude: "85.883000", location_precision: "exact", geocoding_source: "Pinned on a street map by a family member, starting from India Post: Bajrakabari Road S.O, PIN 753001" });
    expect(screen.queryByRole("button", { name: "fake map" })).toBeNull(); // the map closes
  });

  it("proposes approximate when the user did not zoom in to street level", async () => {
    window.localStorage.setItem("vsh.mapTilesConsent", osm!.origin);
    view.zoom = 13;
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(screen.getByRole("button", { name: "Find on map" }));
    await user.click(await screen.findByRole("button", { name: "fake map" }));
    expect(screen.getByText(/zoom in to street level/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use this point" }));
    expect(draft().location_precision).toBe("approximate");
  });

  it("opens at the place's own point when it has one", async () => {
    window.localStorage.setItem("vsh.mapTilesConsent", osm!.origin);
    const user = userEvent.setup();
    renderWithProviders(<Harness initial={{ ...geoDraftFrom(null), latitude: "25.4358", longitude: "81.8463" }} />);
    await user.click(screen.getByRole("button", { name: "Find on map" }));
    await screen.findByRole("button", { name: "fake map" });
    expect(started).toHaveBeenCalledWith({ lat: 25.4358, lng: 81.8463, zoom: 17 });
  });

  it("can take the post office's point as it is, always approximate and credited to India Post", async () => {
    renderWithProviders(<Harness />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Use the post office location (approximate)" }));
    expect(draft()).toMatchObject({ latitude: "20.468512", longitude: "85.879001", location_precision: "approximate", geocoding_source: "India Post: Bajrakabari Road S.O, PIN 753001" });
  });

  it("asks for coordinate privacy on an exact point at a family's house", () => {
    const exact = { ...geoDraftFrom(null), latitude: "20.4626", longitude: "85.883", location_precision: "exact" as const };
    const { unmount } = renderWithProviders(<Harness initial={exact} placeType="ancestral_house" />);
    expect(screen.getByRole("note")).toHaveTextContent(/choose below who sees the exact point/);
    unmount();
    renderWithProviders(<Harness initial={exact} placeType="ancestral_house" canPrivacy={false} />);
    expect(screen.getByRole("note")).toHaveTextContent(/Ask a privacy manager/);
  });

  it("says nothing for a village centre or a house whose point is already limited", () => {
    const exact = { ...geoDraftFrom(null), latitude: "20.4626", longitude: "85.883", location_precision: "exact" as const };
    const { unmount } = renderWithProviders(<Harness initial={exact} placeType="village" />);
    expect(screen.queryByRole("note")).toBeNull();
    unmount();
    renderWithProviders(<Harness initial={{ ...exact, coordinate_privacy: "FAMILY_BRANCH" }} placeType="ancestral_house" />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
