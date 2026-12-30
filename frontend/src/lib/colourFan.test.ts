import { describe, expect, it } from "vitest";
import { bookCircles } from "./bookPages";
import type { PosterPerson } from "./cards";
import { fanPlan, fanPoster, fanShapes, fanSheet, linesBeyond, type FanKind, type Measure } from "./colourFan";

const measure: Measure = (s) => s.length * 55;
const slots = (known: number[]): (PosterPerson | null)[] => Array.from({ length: Math.max(...known) + 1 }, (_, i) => (known.includes(i) ? { name: `Given${i} Sharma`, years: null } : null));
const all = (rings: number) => slots(Array.from({ length: 2 ** rings - 1 }, (_, i) => i));

describe("the colour fans", () => {
  it("name older ancestors below the half circle instead of drawing nearly empty rings", () => {
    // the father's father's father's father, and his father
    const far = slots([0, 1, 3, 7, 15, 31]);
    expect(fanPlan("half", far)).toEqual({ rings: 4, lines: [{ of: "Given7 Sharma", as: "ancestors", steps: ["Given15 Sharma", "Given31 Sharma"] }] });
    expect(linesBeyond(slots([0, 1, 3, 7, 16]), 4)).toMatchObject([{ as: "mother" }]);
    expect(linesBeyond(slots([0, 1, 3, 7, 15, 16]), 4)).toMatchObject([{ as: "parents", steps: ["Given15 Sharma & Given16 Sharma"] }]);
  });
  it("draw more rings when too many lines go further back, and never fewer than four", () => {
    expect(fanPlan("half", all(6))).toEqual({ rings: 6, lines: [] });
    expect(fanPlan("circle", slots([0, 1])).rings).toBe(4);
    expect(fanPlan("wide", all(8)).rings).toBe(6);
  });
  it.each(["half", "wide", "circle"] as FanKind[])("write every known name once, inside the %s fan", (kind) => {
    const { cx, cy, outer } = fanSheet(kind);
    for (const rings of [4, 5, 6]) {
      const texts = fanShapes(kind, all(rings), rings, measure).filter((s) => s.kind === "text");
      expect(texts.filter((t) => t.text.includes("Given"))).toHaveLength(2 ** rings - 1);
      for (const t of texts) {
        const half = (measure(t.text, t.face, false) * t.size) / 200;
        const a = (t.turn * Math.PI) / 180;
        for (const side of [-1, 1]) expect(Math.hypot(t.x + Math.cos(a) * half * side - cx, t.y + Math.sin(a) * half * side - cy)).toBeLessThan(outer);
      }
    }
  });
  it("keep long titles and long lines of ancestors on the sheet", () => {
    const long = "Given Name Of Somebody Sharma";
    const words = { title: "A very long name for a family tree that goes on and on", brand: "Vanshavali", subtitle: "9 generations", lines: Array.from({ length: 3 }, () => ({ label: `Ancestors of ${long}`, steps: [long, long, long, long] })) };
    for (const t of fanPoster("half", all(4), 4, words, measure)) {
      if (t.kind !== "text" || t.turn) continue;
      const half = (measure(t.text, t.face, false) * t.size) / 200;
      expect(t.x - half).toBeGreaterThan(32);
      expect(t.x + half).toBeLessThan(1768);
    }
  });
  it("give the book a circle for the person, and for a parent whose line goes beyond it", () => {
    expect(bookCircles(slots([0]))).toEqual([]);
    expect(bookCircles(slots([0, 1, 2]))).toHaveLength(1);
    expect(bookCircles(slots([0, 1, 2, 5, 11, 23, 47])).map((c) => c.name)).toEqual(["Given0 Sharma", "Given2 Sharma"]);
  });
});
