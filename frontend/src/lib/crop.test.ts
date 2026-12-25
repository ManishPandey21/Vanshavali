import { describe, expect, it } from "vitest";
import { CENTRED, cropSquare, dragCrop, isCentred } from "./crop";

describe("profile photo frame", () => {
  it("starts as the middle square, as the plain photo already looks in a circle", () => {
    expect(cropSquare(1200, 800, CENTRED)).toEqual({ sx: 200, sy: 0, size: 800 });
    expect(isCentred(CENTRED)).toBe(true);
  });
  it("never leaves the photo, however far it is moved or zoomed", () => {
    for (const c of [{ zoom: 9, x: 5, y: -5 }, { zoom: 1, x: -1, y: 1 }, { zoom: 0, x: 1, y: 1 }]) {
      const { sx, sy, size } = cropSquare(1200, 800, c);
      expect(sx).toBeGreaterThanOrEqual(0);
      expect(sy).toBeGreaterThanOrEqual(0);
      expect(sx + size).toBeLessThanOrEqual(1200);
      expect(sy + size).toBeLessThanOrEqual(800);
    }
  });
  it("follows the finger: dragging right shows more of the left side", () => {
    const c = dragCrop(1200, 800, CENTRED, 40, 40, 400);
    expect(cropSquare(1200, 800, c).sx).toBeCloseTo(200 - 80);
    expect(c.y).toBe(0); // no room above or below at zoom 1
  });
});
