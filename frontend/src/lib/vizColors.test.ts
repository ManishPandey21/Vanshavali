import { describe, expect, it } from "vitest";
import type { VizPerson } from "../api/types";
import { MATERNAL, PATERNAL, STATUS_COLOUR } from "./familyLines";
import { MEANING, PALETTE, buildLegend, colorKey, HIDDEN_COLOR, OTHER_COLOR, SELF_COLOR, yearsLabel } from "./vizColors";

const person = (over: Partial<VizPerson> = {}): VizPerson => ({
  id: "p",
  display_name: "Mohan",
  profile_status: "deceased",
  birth_display: "1955",
  death_display: "2015",
  branch_ids: ["b1"],
  birth_place: { name: "Bhadohi" },
  village: "Bhadohi",
  completeness: { score: 0.5, missing: ["sources"] },
  ...over,
});

describe("chart colour keys", () => {
  it("derives keys for every colour mode", () => {
    const p = person();
    expect(colorKey(p, "side", "paternal")).toBe("paternal");
    expect(colorKey(p, "birthplace", "x")).toBe("Bhadohi");
    expect(colorKey(p, "branch", "x", { b1: "Iyers of Bhadohi" })).toBe("Iyers of Bhadohi");
    expect(colorKey(p, "completeness", "x")).toBe("partial");
    expect(colorKey(p, "living", "x")).toBe("deceased");
    expect(colorKey(person({ birth_place: null }), "birthplace", "x")).toBe("unknown");
    expect(colorKey(null, "side", "self")).toBeNull();
  });

  it("gives frequent keys colours and groups the rest", () => {
    const legend = buildLegend(["a", "a", "b", "c", null], 2);
    expect(legend.entries.map((e) => e.key)).toEqual(["a", "b", "__other__"]);
    expect(legend.color("c")).toBe(OTHER_COLOR);
    expect(legend.color(null)).toBe(HIDDEN_COLOR);
    expect(legend.color("a")).not.toBe(legend.color("b"));
  });

  it("keeps a fixed colour for the person at the centre, whatever the counts", () => {
    const legend = buildLegend(["paternal", "self", "maternal", "maternal"], undefined, { self: SELF_COLOR });
    expect(legend.entries[0]).toEqual({ key: "self", color: SELF_COLOR, count: 1 });
    expect(legend.color("self")).toBe(SELF_COLOR);
    expect(new Set(legend.entries.map((e) => e.color)).size).toBe(3);
    expect(buildLegend(["a"], undefined, { self: SELF_COLOR }).entries.map((e) => e.key)).toEqual(["a"]);
  });

  it("formats lifespans", () => {
    expect(yearsLabel(person())).toBe("1955–2015");
    expect(yearsLabel(person({ profile_status: "living", death_display: null }))).toBe("1955–");
    expect(yearsLabel(person({ birth_display: "1950-10-12", birth_year: 1950, death_display: null, death_year: null }))).toBe("1950–?");
    expect(yearsLabel(person({ birth_display: "c. 1900", birth_year: 1900, death_display: "1960", death_year: 1960 }))).toBe("c. 1900–1960");
  });
});

describe("one colour, one meaning (ADR-0050 §2)", () => {
  it("keeps the sides and living / passed away in their own colour whatever their number", () => {
    const sides = buildLegend(["maternal", "maternal", "paternal", "self"], undefined, MEANING.side);
    expect([sides.color("paternal"), sides.color("maternal")]).toEqual([PATERNAL, MATERNAL]);
    const lives = buildLegend(["deceased", "deceased", "living", "unknown"], undefined, MEANING.living);
    expect(["living", "deceased", "unknown"].map((k) => lives.color(k))).toEqual([STATUS_COLOUR.living, STATUS_COLOUR.deceased, STATUS_COLOUR.unknown]);
  });

  it("never paints a village or a branch in a colour that already means something", () => {
    for (const taken of [PATERNAL, MATERNAL, ...Object.values(STATUS_COLOUR)]) expect(PALETTE).not.toContain(taken);
  });
});
