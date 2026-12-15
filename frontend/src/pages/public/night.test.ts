import { describe, expect, it } from "vitest";
import { litPath } from "./night";

describe("litPath (phases of the Moon)", () => {
  it("is a full disc at full moon and a half disc at the quarters", () => {
    // Full moon: both arcs have the full radius and close the circle on the opposite side.
    expect(litPath(10, 0.5)).toBe("M0 -10 A10 10 0 0 1 0 10 A10 10 0 0 1 0 -10 Z");
    // First quarter: right half lit; the terminator has no width, a straight line whichever way it sweeps.
    expect(litPath(10, 0.25)).toMatch(/^M0 -10 A10 10 0 0 1 0 10 A0 10 0 0 [01] 0 -10 Z$/);
    // Last quarter: left half lit.
    expect(litPath(10, 0.75)).toMatch(/^M0 -10 A10 10 0 0 0 0 10 A0 10 0 0 [01] 0 -10 Z$/);
  });

  it("lights the right limb while waxing and the left while waning", () => {
    expect(litPath(10, 0.1)).toContain("A10 10 0 0 1 0 10");
    expect(litPath(10, 0.9)).toContain("A10 10 0 0 0 0 10");
  });
});
