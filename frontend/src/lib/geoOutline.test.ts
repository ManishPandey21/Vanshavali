import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../i18n/locales/en.json";
import { contains, labelSpots, loadOutline } from "./geoOutline";
import { boundsOf, INDIA, mapBounds, projector, visibleBounds } from "./geo";

const at = (longitude: number, latitude: number) => ({ longitude, latitude });
const file = resolve(__dirname, "geoOutline.data.json");

describe("the bundled outline", () => {
  it("draws India's external boundary as the Survey of India depicts it", async () => {
    const { states } = await loadOutline();
    const home = (lng: number, lat: number) => states.find((s) => contains(s, at(lng, lat)))?.key;
    // Pakistan-administered and China-administered areas claimed by India, and Arunachal Pradesh
    expect(home(73.47, 34.37)).toBe("JK"); // Muzaffarabad
    expect(home(73.75, 33.15)).toBe("JK"); // Mirpur
    expect(home(74.31, 35.92)).toBe("LA"); // Gilgit
    expect(home(75.63, 35.3)).toBe("LA"); // Skardu
    expect(home(76.6, 36.05)).toBe("LA"); // Shaksgam valley
    expect(home(77.1, 35.4)).toBe("LA"); // Siachen glacier
    expect(home(79.3, 35.1)).toBe("LA"); // Aksai Chin
    expect(home(91.86, 27.59)).toBe("AR"); // Tawang
    expect(home(97.02, 28.13)).toBe("AR"); // Walong
    // ... and nothing beyond it
    for (const [lng, lat] of [[74.34, 31.55], [73.05, 33.7], [85.32, 27.7], [90.41, 23.8], [89.64, 27.47], [91.1, 29.65], [79.86, 6.93]]) expect(home(lng, lat)).toBeUndefined();
  });

  it("has every state and union territory, each with a name and a label inside it", async () => {
    const { states, rivers } = await loadOutline();
    expect(states.map((s) => s.key).sort()).toEqual(Object.keys(en.familyMap.state).sort());
    expect(states).toHaveLength(36);
    for (const s of states) expect(contains(s, s.label), s.key).toBe(true);
    expect(rivers.map((r) => r.key).sort()).toEqual(Object.keys(en.familyMap.river).sort());
  });

  it("covers the coast of the whole world, for families abroad", async () => {
    const { land } = await loadOutline();
    const dry = (lng: number, lat: number) => land.some((l) => contains(l, at(lng, lat)));
    for (const [lng, lat] of [[-1.5, 52.5], [-100, 40], [57.55, -20.25], [178, -17.8], [54.5, 24], [103.8, 1.4]]) expect(dry(lng, lat), `${lng},${lat}`).toBe(true);
    expect(dry(-40, 30)).toBe(false);
  });

  it("stays small and carries its credit", () => {
    expect(statSync(file).size).toBeLessThan(200_000);
    expect(JSON.parse(readFileSync(file, "utf8")).credit).toMatch(/DataMeet.*CC BY 4\.0.*Natural Earth.*not for legal use/);
  });

  it("names a state in the part of it that is in view", async () => {
    const { states } = await loadOutline();
    const rajasthan = states.find((s) => s.key === "RJ")!;
    const view = { minLat: 26.5, maxLat: 28, minLng: 71, maxLng: 72.5 };
    const [spot] = labelSpots(rajasthan, view);
    expect(contains(rajasthan, spot)).toBe(true);
    expect(spot.latitude).toBeGreaterThan(view.minLat);
    expect(spot.latitude).toBeLessThan(view.maxLat);
    expect(labelSpots(rajasthan, { minLat: 10, maxLat: 12, minLng: 76, maxLng: 78 })).toEqual([]);
  });
});

describe("mapBounds", () => {
  it("shows a village closely, and the whole country rather than a cut-off one", () => {
    const village = mapBounds([at(82.57, 25.39)])!;
    expect(village.maxLat - village.minLat).toBe(4);
    expect(mapBounds([at(77.58, 34.15), at(79.7, 12.83)])).toEqual(INDIA);
    expect(mapBounds([at(77.58, 34.15), at(57.5, -20.16)])!.minLat).toBeLessThan(-20);
    expect(mapBounds([])).toBeNull();
  });
});

describe("visibleBounds", () => {
  it("covers the whole drawing, margins included", () => {
    const b = boundsOf([at(82.57, 25.39)], 0.5, 4)!;
    const v = visibleBounds(b, 720, 460);
    const project = projector(b, 720, 460);
    expect(project({ latitude: v.maxLat, longitude: v.minLng })).toEqual({ x: expect.closeTo(0, 3), y: expect.closeTo(0, 3) });
    expect(project({ latitude: v.minLat, longitude: v.maxLng })).toEqual({ x: expect.closeTo(720, 3), y: expect.closeTo(460, 3) });
  });
});
