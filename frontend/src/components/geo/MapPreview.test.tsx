import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";
import { svgMarkup } from "../../lib/exportChart";
import { MapPreview, type MapPin } from "./MapPreview";

const pins: MapPin[] = [
  { id: "e1", label: "Birth — Ramaswamy Iyer", year: 1920, kind: "event", place: "Kanchipuram", latitude: 12.834, longitude: 79.704, precision: "approximate" },
  { id: "h1", label: "Ancestral village: Kanchipuram", kind: "heritage", place: "Kanchipuram", latitude: 12.834, longitude: 79.704, precision: "approximate" },
  { id: "e2", label: "Temple prize — Ravi Iyer", kind: "event", place: null, latitude: 12.3, longitude: 79.1, precision: null },
];

const renderMap = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <MapPreview title="the family" pins={pins} />
    </I18nextProvider>,
  );

describe("MapPreview", () => {
  it("draws records at one spot as one reachable marker that names the place and lists them all", async () => {
    renderMap();
    const markers = screen.getAllByRole("button", { pressed: false });
    expect(markers).toHaveLength(2);
    const shared = screen.getByRole("button", { name: "2 records at Kanchipuram" });
    await userEvent.click(shared);
    const details = screen.getByRole("status");
    expect(within(details).getByText("Kanchipuram", { selector: "strong" })).toBeInTheDocument();
    expect(details).toHaveTextContent("2 records here");
    expect(details).toHaveTextContent("Birth — Ramaswamy Iyer (1920) · Kanchipuram");
    expect(details).toHaveTextContent("Ancestral village: Kanchipuram · Kanchipuram");
  });

  it("says when no place name is recorded instead of inferring one", async () => {
    renderMap();
    const lone = screen.getByRole("button", { name: "Temple prize — Ravi Iyer, Place name not recorded" });
    await userEvent.click(lone);
    expect(within(screen.getByRole("status")).getByText("Place name not recorded", { selector: "strong" })).toBeInTheDocument();
  });

  it("gives the list a Place column", () => {
    renderMap();
    const table = screen.getByRole("table", { hidden: true });
    expect(within(table).getByRole("columnheader", { name: "Place", hidden: true })).toBeInTheDocument();
    const row = within(table).getByRole("row", { name: /Temple prize/, hidden: true });
    expect(row).toHaveTextContent("Place name not recorded");
  });

  it("draws state outlines and rivers under the places without asking any other site", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const ref = createRef<SVGSVGElement>();
    render(<MapPreview title="the family" pins={pins} svgRef={ref} />);
    const outline = await screen.findByTestId("map-outline");
    for (const layer of ["states", "borders", "india", "rivers"]) expect(outline.querySelector(`[data-layer=${layer}]`)?.getAttribute("d")).toMatch(/^M/);
    expect(within(outline).getByText("Tamil Nadu")).toBeInTheDocument();
    // decorative, and always underneath the markers
    expect(outline).toHaveAttribute("aria-hidden", "true");
    expect(outline.compareDocumentPosition(screen.getByRole("button", { name: "2 records at Kanchipuram" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/Not for legal use/)).toHaveTextContent("DataMeet India (CC BY 4.0)");
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();

    // a downloaded file has the outline, its own colours and the credit the licence asks for
    Object.defineProperty(ref.current, "viewBox", { value: { baseVal: null } });
    const file = svgMarkup(ref.current!);
    expect(file).toMatch(/<path[^>]*stroke="#9a7b4f"[^>]*data-layer="india"/);
    expect(file).toMatch(/<text data-export-only="true"(?![^>]*display)[^>]*>[^<]*Natural Earth/);
    expect(file).not.toContain("var(--");
  });

  it("still maps places outside India, over the coast", async () => {
    render(<MapPreview title="the family" pins={[{ id: "m", label: "Home", kind: "event", place: "Port Louis", latitude: -20.16, longitude: 57.5 }]} />);
    const outline = await screen.findByTestId("map-outline");
    expect(outline.querySelector("path")?.getAttribute("d")).toMatch(/^M/);
    expect(outline.querySelector("[data-layer=states]")).toHaveAttribute("d", "");
    expect(outline.querySelectorAll("text")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Home, Port Louis" })).toBeInTheDocument();
  });
});
