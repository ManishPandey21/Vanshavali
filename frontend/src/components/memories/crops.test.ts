import { describe, expect, it } from "vitest";
import { MIN_SIDE, between, cutSize, dragCorner, fit, isPrint, turned } from "./crops";
import { around, moved } from "./TaggedPhoto";

describe("cutting prints out of an album page", () => {
  it("keeps a box on the page and never smaller than a print", () => {
    expect(fit({ x: 0.8, y: -0.2, w: 0.5, h: 0.5 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
    expect(fit({ x: 0, y: 0, w: 0, h: 2 })).toEqual({ x: 0, y: 0, w: MIN_SIDE, h: 1 });
  });
  it("draws in any direction and ignores a slip of the finger", () => {
    const b = between(0.75, 0.5, 0.25, 0.25);
    expect(b).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.25 });
    expect(isPrint(b)).toBe(true);
    expect(isPrint(between(0.5, 0.5, 0.51, 0.51))).toBe(false);
  });
  it("moves one corner and leaves the opposite one", () => {
    const b = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    expect(dragCorner(b, "nw", 0.25, 0.25)).toEqual({ x: 0.5, y: 0.5, w: 0.25, h: 0.25 });
    expect(dragCorner(b, "se", 5, 0)).toEqual({ x: 0.25, y: 0.25, w: 0.75, h: 0.5 });
    const crossed = dragCorner(b, "nw", 0.9, 0); // dragged past the far edge: stops, does not flip
    expect(crossed.w).toBeCloseTo(MIN_SIDE);
    expect(crossed.x + crossed.w).toBeCloseTo(0.75);
  });
  it("keeps full detail up to what phones can handle", () => {
    expect(cutSize({ x: 0, y: 0, w: 0.5, h: 0.5 }, 4000, 3000)).toEqual({ w: 2000, h: 1500 });
    const big = cutSize({ x: 0, y: 0, w: 1, h: 1 }, 12000, 9000);
    expect(big.w * big.h).toBeLessThanOrEqual(16_010_000);
    expect(big.w / big.h).toBeCloseTo(4 / 3, 2);
  });
  it("turns a quarter at a time", () => expect([0, 90, 180, 270].map((t) => turned(t as 0))).toEqual([90, 180, 270, 0]));
});

describe("marks on a photo", () => {
  it("looks square on a wide photo, stays inside, and can be a dot", () => {
    expect(around(0.5, 0.5, 0.2, 1.5)).toEqual({ x: 0.4, y: 0.35, w: 0.2, h: expect.closeTo(0.3) });
    const edge = around(1, 1, 0.2, 1);
    expect([edge.x, edge.y]).toEqual([0.8, 0.8]);
    expect(around(0.3, 0.4, 0, 1)).toEqual({ x: 0.3, y: 0.4 });
  });
  it("keeps the shape of a drawn box when it is moved", () => {
    expect(moved({ x: 0, y: 0, w: 0.2, h: 0.4 }, 0.5, 0.5)).toEqual({ x: 0.4, y: 0.3, w: 0.2, h: 0.4 });
  });
});
