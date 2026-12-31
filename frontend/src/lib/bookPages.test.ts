import { describe, expect, it } from "vitest";
import type { PersonSummary } from "../api/types";
import { INDEX_ROWS, bookCharts, bookPages, paginate, registerParts } from "./bookPages";
import type { BookChapter } from "./familyBook";
import { knownTree, slotsAbove } from "./knownTree";

const person = (name: string) => ({ id: name, display_name: name }) as PersonSummary;
const chapter = (generation: number, names: string[]): BookChapter => ({ generation, entries: names.map((n) => ({ person: person(n), parents: [], partners: [`${n}'s partner`], children: [] })) });
const slots = (known: number[]) => Array.from({ length: Math.max(...known) + 1 }, (_, i) => (known.includes(i) ? { name: `p${i}`, years: null } : null));

describe("known ancestors", () => {
  it("draws a line of single parents straight up and keeps couples side by side", () => {
    const t = knownTree(slots([0, 1, 2, 3, 7]), 8, 8);
    expect(t).toMatchObject({ generations: 4, columns: 2 });
    const at = Object.fromEntries(t.nodes.map((n) => [n.slot, n.column]));
    expect(at).toEqual({ 0: 1, 1: 0.5, 2: 1.5, 3: 0.5, 7: 0.5 });
  });
  it("never lets two boxes of a generation touch", () => {
    const t = knownTree(slots([0, 1, 2, 3, 4, 6, 8, 9, 10, 13]), 8, 8);
    for (let g = 0; g < t.generations; g++) {
      const row = t.nodes.filter((n) => n.generation === g).map((n) => n.column);
      row.slice(1).forEach((x, i) => expect(x - row[i]!).toBeGreaterThanOrEqual(t.room[g]!));
      expect(t.room[g]).toBeGreaterThanOrEqual(1);
    }
  });
  it("takes out one ancestor's own line", () => {
    expect(slotsAbove(["a", "b", "c", "d", "e", "f", "g"], 2)).toEqual(["c", "f", "g"]);
  });
});

describe("the pages of the family book", () => {
  it("uses no more sheets than needed and fills them evenly", () => {
    expect(paginate(Array(11).fill(20) as number[], 200)).toEqual([6, 5]);
    expect(paginate([90, 90, 20, 90, 90], 200)).toEqual([3, 2]);
    expect(paginate([], 200)).toEqual([]);
    expect(paginate([300, 10], 200)).toEqual([1, 1]); // somebody with a very long entry still gets a page
  });
  it("puts the first small generations together and names everybody once", () => {
    const parts = registerParts([chapter(1, ["B"]), chapter(2, ["A", "C"]), chapter(3, ["D", "E", "F"]), chapter(4, ["G"]), chapter(5, ["H"])]);
    expect(parts.map((p) => [p.from, p.to, p.entries.length])).toEqual([[1, 3, 6], [4, 4, 1], [5, 5, 1]]);
  });
  it("gives a parent a chart of their own only when their line goes further back", () => {
    expect(bookCharts(slots([0]))).toEqual([]);
    expect(bookCharts(slots([0, 1, 2]))).toHaveLength(1);
    expect(bookCharts(slots([0, 1, 2, 5, 11, 23])).map((c) => c.name)).toEqual(["p0", "p2"]);
  });
  it("numbers the index by the page each person is on, tells namesakes apart, and ends on a multiple of four", () => {
    const names = Array.from({ length: INDEX_ROWS + 4 }, (_, i) => `Person ${String(i).padStart(2, "0")}`);
    const parts = registerParts([chapter(1, ["Asha"]), chapter(2, [...names, "Asha"])]);
    const pages = bookPages(slots([0, 1, 2]), parts, parts.map((p) => p.entries.map(() => 30)), 211);
    expect(pages.length % 4).toBe(0);
    expect([pages[0]!.kind, pages[1]!.kind, pages[pages.length - 1]!.kind]).toEqual(["cover", "contents", "back"]);
    const rows = pages.flatMap((p) => (p.kind === "index" ? p.rows : []));
    expect(rows).toHaveLength(names.length + 2);
    for (const r of rows) {
      const page = pages[r.page - 1]!;
      expect(page.kind === "register" && page.entries.some((e) => e.person.display_name === r.name)).toBe(true);
    }
    expect(rows.filter((r) => r.name === "Asha").map((r) => r.also)).toEqual(["Asha's partner", "Asha's partner"]);
    expect(rows.find((r) => r.name === "Person 01")!.also).toBeNull();
  });
});
