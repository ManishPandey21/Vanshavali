import { describe, expect, it } from "vitest";
import { daysUntil } from "./daysAway";

describe("daysUntil", () => {
  it("counts calendar days on the reader's own clock, whatever the hour", () => {
    expect(daysUntil("2027-01-09", new Date(2026, 11, 24, 23, 59))).toBe(16);
    expect(daysUntil("2026-12-24", new Date(2026, 11, 24, 0, 1))).toBe(0);
    expect(daysUntil("2026-12-23", new Date(2026, 11, 24))).toBe(-1);
  });
});
