import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/utils";
import { tileConfig } from "../../lib/mapTiles";
import PinpointMap from "./PinpointMap";

const tooltip = vi.hoisted(() => vi.fn());
vi.mock("leaflet", () => ({ default: {
  map: () => {
    const map = { setView: () => map, attributionControl: { setPrefix: vi.fn() }, on: vi.fn(), remove: vi.fn(), getCenter: () => ({ lat: 25, lng: 82 }), getZoom: () => 15 };
    return map;
  },
  tileLayer: () => { const layer = { on: () => layer, addTo: vi.fn() }; return layer; },
  circleMarker: () => { const marker = { bindTooltip: (label: unknown) => { tooltip(label); return marker; }, addTo: () => marker, remove: vi.fn() }; return marker; },
} }));

describe("post-office marker labels", () => {
  it("passes external office names to Leaflet as literal text, never HTML", () => {
    const name = '<img src=x onerror=alert(1)><a href="https://evil.invalid">Office</a>';
    renderWithProviders(<PinpointMap tiles={tileConfig()!} start={{ lat: 25, lng: 82, zoom: 15 }} office={{ lat: 25, lng: 82, name }} onCentre={vi.fn()} />);
    const label = tooltip.mock.calls.at(-1)![0];
    expect(label).toBeInstanceOf(HTMLElement);
    expect(label.textContent).toContain(name);
    expect(label.querySelector("img, a")).toBeNull();
  });
});
