import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_TILE_URL, hasMapConsent, officeLocality, postalTitle, precisionForZoom, setMapConsent, tileConfig } from "./mapTiles";

afterEach(() => window.localStorage.clear());

describe("tileConfig", () => {
  it("defaults to OpenStreetMap's tiles with their attribution", () => {
    const c = tileConfig(undefined, undefined)!;
    expect(c.url).toBe(DEFAULT_TILE_URL);
    expect(c.origin).toBe("https://tile.openstreetmap.org");
    expect(c.attribution).toMatch(/OpenStreetMap contributors/);
  });
  it("can be switched off, and refuses a non-https or templateless URL", () => {
    expect(tileConfig("off", undefined)).toBeNull();
    expect(tileConfig("OFF", undefined)).toBeNull();
    expect(tileConfig("http://tiles.example.org/{z}/{x}/{y}.png", undefined)).toBeNull();
    expect(tileConfig("https://tiles.example.org/tile.png", undefined)).toBeNull();
    expect(tileConfig("javascript:alert(1)//{z}{x}{y}", undefined)).toBeNull();
    expect(tileConfig("https://tiles.example.org/{z}/{x}/{y}.png", "© Example")).toMatchObject({ origin: "https://tiles.example.org", attribution: "© Example" });
  });
});

describe("consent", () => {
  it("is remembered per provider and can be withdrawn", () => {
    const osm = tileConfig(undefined, undefined)!;
    const other = tileConfig("https://tiles.example.org/{z}/{x}/{y}.png", undefined)!;
    expect(hasMapConsent(osm)).toBe(false);
    setMapConsent(osm);
    expect(hasMapConsent(osm)).toBe(true);
    expect(hasMapConsent(other)).toBe(false); // agreeing to one provider is not agreeing to another
    setMapConsent(null);
    expect(hasMapConsent(osm)).toBe(false);
  });
});

describe("helpers", () => {
  it("proposes exact only at street level", () => {
    expect(precisionForZoom(17)).toBe("exact");
    expect(precisionForZoom(19)).toBe("exact");
    expect(precisionForZoom(16)).toBe("approximate");
  });
  it.each([
    ["Rampur B.O", "Rampur"],
    ["Phulpur S.O", "Phulpur"],
    ["Cuttack G.P.O.", "Cuttack"],
    ["Allahabad H.O", "Allahabad"],
    ["Gandhi Bhawan S.O (Cuttack)", "Gandhi Bhawan S.O (Cuttack)"],
    ["Sobha", "Sobha"],
  ])("takes the office type off %s", (office, locality) => {
    expect(officeLocality(office)).toBe(locality);
  });
  it("title-cases India Post's capitals", () => {
    expect(postalTitle("CUTTACK")).toBe("Cuttack");
    expect(postalTitle("24 PARAGANAS NORTH")).toBe("24 Paraganas North");
    expect(postalTitle("JAMMU & KASHMIR")).toBe("Jammu & Kashmir");
  });
});
