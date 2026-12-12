import { describe, expect, it } from "vitest";
import type { FamilyGraphEdge, FamilyGraphLink, FamilyGraphNode } from "../api/types";
import { layoutFamily } from "./familyLayout";
import { COUPLE_GAP, NODE_H, NODE_W, ROW_H, neighbour } from "./treeLayout";

const node = (id: string, generation: number, component = 0, hidden = false): FamilyGraphNode => ({
  id,
  generation,
  component,
  hidden,
  person: hidden ? null : { id, display_name: id, profile_status: "deceased", sex_at_birth: null },
});
const parent = (source: string, target: string): FamilyGraphEdge => ({ source, target, type: "biological_parent", lineage: "biological" });
const union = (a: string, b: string, type: FamilyGraphLink["type"] = "spouse"): FamilyGraphLink => ({ a, b, kind: "union", type });

/** Both sides of two marriages, a second marriage, a hidden relative and an explicit sibling. */
const family = {
  nodes: [
    node("Anita", 0),
    node("Ramesh", 0),
    node("Sita", 0),
    node("Mama", 0),
    node("Samdhi", 0),
    node("Nana", -1),
    node("Nani", -1),
    node("Dada", -1),
    node("Son", 1),
    node("Bahu", 1),
    node("Half", 1),
    node("Saala", 1),
    node("hidden-0-12", 1, 0, true),
    node("Grandkid", 2),
  ],
  edges: [
    parent("Nana", "Anita"),
    parent("Nani", "Anita"),
    parent("Nana", "Mama"),
    parent("Nani", "Mama"),
    parent("Dada", "Ramesh"),
    parent("Anita", "Son"),
    parent("Ramesh", "Son"),
    parent("Ramesh", "Half"),
    parent("Sita", "Half"),
    parent("Samdhi", "Bahu"),
    parent("Son", "Grandkid"),
    parent("Bahu", "Grandkid"),
    parent("Anita", "hidden-0-12"),
  ],
  links: [
    union("Nana", "Nani"),
    union("Anita", "Ramesh"),
    union("Ramesh", "Sita", "divorced_spouse"),
    union("Son", "Bahu"),
    { a: "Bahu", b: "Saala", kind: "sibling", type: "sibling" } as FamilyGraphLink,
  ],
  rootId: "Anita",
};

function overlaps(layout: ReturnType<typeof layoutFamily>) {
  const all = [...layout.nodes.values()];
  return all.some((a) => all.some((b) => a !== b && a.y === b.y && Math.abs(a.x - b.x) < NODE_W));
}

describe("complete family layout", () => {
  it("orders a path of unions so every feasible partner pair is adjacent", () => {
    const data = { nodes: ["A", "B", "C", "D"].map((id) => node(id, 0)), edges: [], links: [union("A", "B"), union("A", "C"), union("B", "D")] };
    const l = layoutFamily(data);
    for (const u of data.links) expect(Math.abs(l.nodes.get(u.a)!.x - l.nodes.get(u.b)!.x)).toBe(NODE_W + COUPLE_GAP);
    const reordered = layoutFamily({ ...data, nodes: [...data.nodes].reverse(), links: [...data.links].reverse() });
    for (const id of ["A", "B", "C", "D"]) expect(reordered.nodes.get(id)).toEqual(l.nodes.get(id));
  });

  it("reduces the avoidable crossing between a shared child and a half sibling", () => {
    const l = layoutFamily({ nodes: [node("P", 0), node("Q", 0), node("A", 1), node("B", 1)], edges: [parent("P", "A"), parent("P", "B"), parent("Q", "A")], links: [] });
    expect((l.nodes.get("P")!.x - l.nodes.get("Q")!.x) * (l.nodes.get("B")!.x - l.nodes.get("A")!.x)).toBeGreaterThan(0);
  });

  it("does not insert a sibling with unrecorded parents between recorded children", () => {
    const l = layoutFamily({ nodes: [node("P", 0), ...["A", "B", "C"].map((id) => node(id, 1))], edges: [parent("P", "A"), parent("P", "C")], links: [{ a: "A", b: "B", kind: "sibling", type: "sibling" }] });
    const row = [...l.nodes.values()].filter((n) => n.y === ROW_H).sort((a, b) => a.x - b.x).map((n) => n.node.id);
    expect(Math.abs(row.indexOf("A") - row.indexOf("C"))).toBe(1);
    expect(l.edges).toHaveLength(2);
  });

  it("weights geometric neighbours once while retaining distinct typed parent facts", () => {
    const data = { nodes: [node("A", 0), node("B", 0), node("C", 1), node("D", 1)], edges: [parent("A", "C"), parent("B", "C"), parent("A", "D")], links: [union("A", "B")] };
    const base = layoutFamily(data);
    const extra = layoutFamily({ ...data, edges: [...data.edges, { ...parent("A", "C"), type: "adoptive_parent" }] });
    for (const n of data.nodes) expect(extra.nodes.get(n.id)).toEqual(base.nodes.get(n.id));
    expect(extra.edges).toHaveLength(4);
  });

  it("navigates actual occupied rows even when shelves or generation gaps break the row lattice", () => {
    const l = layoutFamily({ nodes: [node("A", 0), node("B", 2)], edges: [parent("A", "B")], links: [] });
    expect(neighbour(l, "A", "ArrowDown")).toBe("B");
    expect(neighbour(l, "B", "ArrowUp")).toBe("A");
  });

  it("packs small components beside a tall family without joining or overlapping their padded boxes", () => {
    const nodes = Array.from({ length: 8 }, (_, i) => node(`G${i}`, i));
    const edges = nodes.slice(1).map((n, i) => parent(nodes[i].id, n.id));
    const l = layoutFamily({ nodes: [...nodes, node("Other", 0, 1), node("Loner", 0, 2)], edges, links: [] });
    expect(l.height).toBe(7 * ROW_H + NODE_H);
    expect(l.groups![1].x).toBeGreaterThan(l.groups![0].x + l.groups![0].width);
    for (const a of l.groups!) for (const b of l.groups!) if (a !== b) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    expect(l.edges).toEqual(edges);
  });

  it("places every returned person exactly once, with nobody overlapping", () => {
    const l = layoutFamily(family);
    expect(l.nodes.size).toBe(family.nodes.length);
    expect(overlaps(l)).toBe(false);
    expect(l.rootId).toBe("Anita");
    expect(l.noRootHighlight).toBe(false);
  });

  it("keeps partners side by side on one row, including a second marriage", () => {
    const l = layoutFamily(family);
    const at = (id: string) => l.nodes.get(id)!;
    for (const [a, b] of [
      ["Nana", "Nani"],
      ["Anita", "Ramesh"],
      ["Son", "Bahu"],
    ]) {
      expect(at(a).y).toBe(at(b).y);
      expect(Math.abs(at(a).x - at(b).x)).toBeLessThanOrEqual(NODE_W + COUPLE_GAP);
    }
    expect(at("Sita").y).toBe(at("Ramesh").y);
    expect(l.couples).toHaveLength(4);
  });

  it("puts each generation on its own row: ancestors above, descendants below", () => {
    const l = layoutFamily(family);
    const y = (id: string) => l.nodes.get(id)!.y;
    expect(y("Nana")).toBe(0);
    expect(y("Anita")).toBe(ROW_H);
    expect(y("Son")).toBe(ROW_H * 2);
    expect(y("Grandkid")).toBe(ROW_H * 3);
    expect(y("Samdhi")).toBe(y("Anita")); // an in-law's parent is one row above the in-law
    for (const e of l.edges) expect(l.nodes.get(e.source)!.y).toBeLessThan(l.nodes.get(e.target)!.y);
    expect(l.height).toBe(ROW_H * 3 + NODE_H);
  });

  it("keeps a hidden relative as an unnamed card and draws the sibling link", () => {
    const l = layoutFamily(family);
    expect(l.nodes.get("hidden-0-12")!.node.person).toBeNull();
    expect(l.links).toEqual([{ a: "Bahu", b: "Saala", kind: "sibling" }]);
  });

  it("never draws a line to someone the server did not return", () => {
    // the server leaves a removed person out entirely; an edge that still named them is dropped
    const l = layoutFamily({ ...family, edges: [...family.edges, parent("Removed", "Grandkid")], links: [...family.links, union("Removed", "Mama")] });
    expect(l.nodes.has("Removed")).toBe(false);
    expect(l.edges.some((e) => e.source === "Removed")).toBe(false);
    expect(l.couples.some((c) => c.a === "Removed")).toBe(false);
  });

  it("lays disconnected groups apart and never joins them", () => {
    const l = layoutFamily({
      nodes: [...family.nodes, node("Stranger", 0, 1), node("Other", 0, 1), node("Loner", 0, 2)],
      edges: [...family.edges, parent("Anita", "Stranger")], // a cross-group edge must be ignored
      links: [...family.links, union("Stranger", "Other")],
      rootId: null,
    });
    expect(l.groups).toHaveLength(3);
    expect(l.groups!.map((g) => g.people)).toEqual([13, 2, 1]);
    expect(l.noRootHighlight).toBe(true);
    expect(l.edges.some((e) => e.target === "Stranger")).toBe(false);
    const [a, b, c] = l.groups!;
    const apart = (p: typeof a, q: typeof a) => p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y;
    expect(apart(a, b) && apart(a, c) && apart(b, c)).toBe(true);
    expect(overlaps(l)).toBe(false);
  });

  it("supports keyboard movement along a row and between rows", () => {
    const l = layoutFamily(family);
    const row = [...l.nodes.values()].filter((n) => n.y === l.nodes.get("Anita")!.y).sort((a, b) => a.x - b.x).map((n) => n.node.id);
    const i = row.indexOf("Anita");
    expect(neighbour(l, "Anita", "ArrowRight")).toBe(row[i + 1]);
    expect(neighbour(l, row[0], "ArrowLeft")).toBeNull();
    expect(["Nana", "Nani", "Dada"]).toContain(neighbour(l, "Anita", "ArrowUp"));
    expect(neighbour(l, "Grandkid", "ArrowDown")).toBeNull();
  });

  it("lays out a 5,000-person family quickly and without overlap", () => {
    const nodes: FamilyGraphNode[] = [];
    const edges: FamilyGraphEdge[] = [];
    let level = ["g0-0"];
    nodes.push(node("g0-0", 0));
    for (let g = 1; nodes.length < 5000; g++) {
      const next: string[] = [];
      for (const p of level) {
        for (let k = 0; k < 3 && nodes.length < 5000; k++) {
          const id = `g${g}-${next.length}`;
          nodes.push(node(id, g));
          edges.push(parent(p, id));
          next.push(id);
        }
      }
      level = next;
    }
    const started = performance.now();
    const l = layoutFamily({ nodes, edges, links: [], rootId: "g0-0" });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(l.nodes.size).toBe(5000);
    const byRow = new Map<number, number[]>();
    for (const n of l.nodes.values()) byRow.set(n.y, [...(byRow.get(n.y) ?? []), n.x]);
    for (const xs of byRow.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(NODE_W);
    }
  });

  it("puts the husband on the left of his wife, whichever of them is the family's own child", () => {
    const sexed = (id: string, generation: number, sex: "male" | "female"): FamilyGraphNode => ({
      ...node(id, generation),
      person: { id, display_name: id, profile_status: "living", sex_at_birth: sex },
    });
    const l = layoutFamily({
      nodes: [sexed("Father", 0, "male"), sexed("Mother", 0, "female"), sexed("Daughter", 1, "female"), sexed("Husband", 1, "male")],
      edges: [parent("Father", "Daughter"), parent("Mother", "Daughter")],
      links: [union("Mother", "Father"), union("Daughter", "Husband")],
      rootId: "Daughter",
    });
    const x = (id: string) => l.nodes.get(id)!.x;
    expect(x("Father")).toBeLessThan(x("Mother"));
    expect(x("Husband")).toBeLessThan(x("Daughter"));
    expect(x("Daughter") - x("Husband")).toBe(NODE_W + COUPLE_GAP);
  });

  it("places a child married into another family in the graph beside the in-laws", () => {
    const sexed = (id: string, generation: number, sex: "male" | "female", birth: number): FamilyGraphNode => ({
      ...node(id, generation),
      person: { id, display_name: id, profile_status: "living", sex_at_birth: sex, birth_year: birth },
    });
    // Ramesh is the eldest, but he married Sunita, whose parents are in the family too
    const l = layoutFamily({
      nodes: [
        sexed("Suresh", 0, "male", 1938), sexed("Kamala", 0, "female", 1942),
        sexed("Hari", 0, "male", 1940), sexed("Savitri", 0, "female", 1945),
        sexed("Ramesh", 1, "male", 1964), sexed("Mahesh", 1, "male", 1967), sexed("Sunita", 1, "female", 1968), sexed("Vijay", 1, "male", 1971),
      ],
      edges: [
        parent("Suresh", "Ramesh"), parent("Kamala", "Ramesh"), parent("Suresh", "Mahesh"), parent("Kamala", "Mahesh"),
        parent("Hari", "Sunita"), parent("Savitri", "Sunita"), parent("Hari", "Vijay"), parent("Savitri", "Vijay"),
      ],
      links: [union("Suresh", "Kamala"), union("Hari", "Savitri"), union("Ramesh", "Sunita")],
      rootId: "Ramesh",
    });
    const x = (id: string) => l.nodes.get(id)!.x;
    expect(x("Mahesh")).toBeLessThan(x("Ramesh"));
    expect(x("Ramesh")).toBeLessThan(x("Sunita"));
    expect(x("Sunita")).toBeLessThan(x("Vijay"));
    expect(x("Suresh")).toBeLessThan(x("Hari"));
    expect(overlaps(l)).toBe(false);
  });
});
