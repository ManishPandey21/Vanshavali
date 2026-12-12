import { describe, expect, it } from "vitest";
import type { FamilyGraphEdge, FamilyGraphLink, FamilyGraphNode } from "../api/types";
import { layoutFamily } from "./familyLayout";
import { LINE_COLOURS, barPath, familyLines } from "./familyLines";
import { NODE_H, NODE_W } from "./treeLayout";

const person = (id: string, generation: number, sex: "male" | "female" | null, birth = 1950): FamilyGraphNode => ({
  id,
  generation,
  component: 0,
  hidden: false,
  person: { id, display_name: id, profile_status: "living", sex_at_birth: sex, birth_year: birth },
});
const parent = (source: string, target: string, lineage = "biological"): FamilyGraphEdge => ({
  source,
  target,
  type: lineage === "legal" ? "adoptive_parent" : "biological_parent",
  lineage,
} as FamilyGraphEdge);
const union = (a: string, b: string): FamilyGraphLink => ({ a, b, kind: "union", type: "spouse" });

/** Husband's parents, wife's parents, the couple, their son and daughter, and a married-in wife. */
const family = layoutFamily({
  nodes: [
    person("Suresh", 0, "male", 1938),
    person("Kamala", 0, "female", 1942),
    person("Hari", 0, "male", 1940),
    person("Savitri", 0, "female", 1945),
    person("Ramesh", 1, "male", 1964),
    person("Sunita", 1, "female", 1968),
    person("Mahesh", 1, "male", 1967),
    person("Geeta", 1, "female", 1970),
    person("Aarav", 2, "male", 1994),
    person("Anaya", 2, "female", 1997),
  ],
  edges: [
    parent("Suresh", "Ramesh"),
    parent("Kamala", "Ramesh"),
    parent("Suresh", "Mahesh"),
    parent("Kamala", "Mahesh"),
    parent("Hari", "Sunita"),
    parent("Savitri", "Sunita"),
    parent("Ramesh", "Aarav"),
    parent("Sunita", "Aarav"),
    parent("Ramesh", "Anaya"),
    parent("Sunita", "Anaya", "legal"),
  ],
  links: [union("Suresh", "Kamala"), union("Hari", "Savitri"), union("Ramesh", "Sunita"), union("Mahesh", "Geeta")],
  rootId: "Ramesh",
});

describe("family lines", () => {
  const lines = familyLines(family);
  const unitOf = (child: string) => lines.units.find((u) => u.children.some((c) => c.id === child))!;

  it("hangs a couple's children from the ring between them, once per child", () => {
    const u = unitOf("Aarav");
    expect(u.ring).toBe(true);
    expect([...u.parents].sort()).toEqual(["Ramesh", "Sunita"]);
    expect(u.children.map((c) => c.id)).toEqual(["Aarav", "Anaya"]);
    const ramesh = family.nodes.get("Ramesh")!;
    const sunita = family.nodes.get("Sunita")!;
    expect(u.x).toBe((ramesh.x + NODE_W + sunita.x) / 2);
    expect(u.y).toBe(ramesh.y + NODE_H / 2);
    // both recorded parent edges stay with the child, so an adoptive line can still be drawn as one
    expect(u.children[1].edges.map((e) => e.lineage).sort()).toEqual(["biological", "legal"]);
    expect(lines.units.filter((x) => x.children.some((c) => c.id === "Aarav"))).toHaveLength(1);
  });

  it("connects a wife's parents to her and a husband's parents to him, in different colours", () => {
    expect(unitOf("Sunita").parents.sort()).toEqual(["Hari", "Savitri"]);
    expect(unitOf("Ramesh").parents.sort()).toEqual(["Kamala", "Suresh"]);
    expect(unitOf("Ramesh").children.map((c) => c.id)).toEqual(["Mahesh", "Ramesh"]);
    expect(unitOf("Sunita").colour).not.toBe(unitOf("Ramesh").colour);
    expect(lines.lineColour.get("Sunita")).toBe(lines.lineColour.get("Hari"));
    // children follow their father's family line
    expect(lines.lineColour.get("Aarav")).toBe(lines.lineColour.get("Suresh"));
    expect(unitOf("Aarav").colour).toBe(lines.lineColour.get("Suresh"));
    for (const c of lines.lineColour.values()) expect(LINE_COLOURS).toContain(c);
  });

  it("marks spouses without parents in the chart, and founding wives, as married in", () => {
    expect([...lines.marriedIn].sort()).toEqual(["Geeta", "Kamala", "Savitri"]);
    // a founding wife is drawn in her husband's family line
    expect(lines.lineColour.get("Kamala")).toBe(lines.lineColour.get("Suresh"));
    expect(lines.lineColour.get("Savitri")).toBe(lines.lineColour.get("Hari"));
  });

  it("falls back to a plain line from a single recorded parent", () => {
    const l = layoutFamily({
      nodes: [person("Mother", 0, "female"), person("Child", 1, null)],
      edges: [parent("Mother", "Child")],
      links: [],
    });
    const f = familyLines(l);
    expect(f.units).toHaveLength(1);
    expect(f.units[0].ring).toBe(false);
    expect(f.units[0].y).toBe(l.nodes.get("Mother")!.y + NODE_H);
    expect(f.stray).toEqual([]);
  });

  it("keeps a contradictory record (parent and child on one row) as a separate line", () => {
    const l = layoutFamily({ nodes: [person("A", 0, "male"), person("B", 0, "female")], edges: [parent("A", "B")], links: [] });
    const f = familyLines(l);
    expect(f.units).toEqual([]);
    expect(f.stray).toHaveLength(1);
  });
});

describe("crossing lines", () => {
  // two lone-parent families: A's bar runs across the row where B's trunk is still coming down
  const n = (id: string, x: number, y: number) => ({ node: { id, generation: y / 132, person: null } as never, x, y, children: [], collapsed: false, hiddenDescendants: 0 });
  const layout = {
    nodes: new Map([
      ["A", n("A", 0, 0)],
      ["A1", n("A1", 0, 132)],
      ["A2", n("A2", 600, 132)],
      ["B", n("B", 300, 0)],
      ["B1", n("B1", 300, 264)],
    ]),
    edges: [parent("A", "A1"), parent("A", "A2"), parent("B", "B1")],
    couples: [],
    width: 800,
    height: 332,
    rows: new Map(),
    rootId: "A",
  } as unknown as Parameters<typeof familyLines>[0];

  it("hops a bar over another family's line with a semicircle, never at its own junctions", () => {
    const lines = familyLines(layout);
    const a = lines.units.find((u) => u.key === "A")!;
    const b = lines.units.find((u) => u.key === "B")!;
    expect(a.hops).toEqual([300 + NODE_W / 2]);
    expect(b.hops).toEqual([]);
    expect(barPath(92, 692, a.busY, a.hops)).toBe(`M92,${a.busY} H${386} A6,6 0 0 1 ${398},${a.busY} H692`);
  });
});
