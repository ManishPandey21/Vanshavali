import { describe, expect, it } from "vitest";
import type { GraphNode, GraphOut } from "../api/types";
import { mergeBranches } from "./branches";
import { layoutGraph, NODE_W } from "./treeLayout";

const person = (id: string, sex: "male" | "female" = "male") => ({ id, display_name: id, profile_status: "living" as const, sex_at_birth: sex });
const node = (id: string, generation: number, extra: Partial<GraphNode> = {}): GraphNode => ({ id, person: person(id), generation, ...extra });
const graph = (root: string, nodes: GraphNode[], edges: [string, string][], unions: [string, string][] = []): GraphOut => ({
  root_id: root,
  direction: "family",
  depth: 25,
  truncated: false,
  nodes,
  edges: edges.map(([source, target]) => ({ source, target, type: "biological_parent" })),
  unions: unions.map(([a, b]) => ({ id: `${a}-${b}`, a, b, type: "spouse" })),
});

// the User Family Tree of Tara: her parents Vikram = Meena (Meena married in, her family not shown)
const base = graph("tara", [node("tara", 0), node("vikram", -1), node("meena", -1, { partner: true, more_family: true, person: person("meena", "female") })], [["vikram", "tara"], ["meena", "tara"]], [["vikram", "meena"]]);
// Meena's branch: her parents and sister, relative to her
const meena = graph("meena", [node("meena", 0, { person: person("meena", "female") }), node("mohan", -1), node("indu", -1, { person: person("indu", "female") }), node("prema", 0, { person: person("prema", "female") }), node("hidden-0", 0, { person: null, hidden: true }), node("vikram", 0, { partner: true })], [["mohan", "meena"], ["indu", "meena"], ["mohan", "prema"], ["indu", "prema"], ["mohan", "hidden-0"]], [["mohan", "indu"], ["vikram", "meena"]]);
meena.direction = "branch";

function noOverlaps(layout: ReturnType<typeof layoutGraph>) {
  for (const ids of layout.rows.values()) {
    const xs = ids.map((id) => layout.nodes.get(id)!.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(NODE_W);
  }
}

describe("merging opened branches (ADR-0040)", () => {
  it("re-bases the branch on the person's row and never duplicates anyone", () => {
    const { graph: g, added } = mergeBranches(base, [{ anchor: "meena", graph: meena }]);
    const gen = Object.fromEntries(g.nodes.map((n) => [n.id, n.generation]));
    expect(gen).toMatchObject({ tara: 0, vikram: -1, meena: -1, mohan: -2, indu: -2, prema: -1 });
    expect(g.nodes.filter((n) => n.id === "vikram")).toHaveLength(1);
    expect(added.get("meena")).toBe(3); // Mohan, Indu and Prema; the placeholder is not counted
    expect((g.unions ?? []).map((u) => u.id).sort()).toEqual(["mohan-indu", "vikram-meena"]);
    expect(g.edges).toHaveLength(2 + 5);
  });

  it("renames a branch's placeholders so they cannot collide with another response's", () => {
    const withHidden = { ...base, nodes: [...base.nodes, node("hidden-0", -2, { person: null, hidden: true })] };
    const { graph: g } = mergeBranches(withHidden, [{ anchor: "meena", graph: meena }]);
    const placeholders = g.nodes.filter((n) => n.hidden).map((n) => n.id).sort();
    expect(placeholders).toEqual(["b:meena:hidden-0", "hidden-0"]);
    expect(g.edges.some((e) => e.source === "mohan" && e.target === "b:meena:hidden-0")).toBe(true);
  });

  it("drops a branch whose person is no longer on the chart", () => {
    const prema = graph("prema", [node("prema", 0)], []);
    const { orphaned, graph: g } = mergeBranches(base, [{ anchor: "prema", graph: prema }]);
    expect(orphaned).toEqual(["prema"]);
    expect(g.nodes).toHaveLength(3);
  });

  it("keeps the pedigree and puts a sister beside her sister, on the outer side, under their parents", () => {
    const { graph: g } = mergeBranches(base, [{ anchor: "meena", graph: meena }]);
    const layout = layoutGraph(g);
    const at = (id: string) => layout.nodes.get(id)!;
    expect(at("meena").y).toBe(at("prema").y);
    expect(at("prema").x).toBeGreaterThan(at("meena").x); // the wife's side is the right
    expect(at("vikram").x).toBeLessThan(at("meena").x); // husband on the left, unchanged
    expect(at("mohan").y).toBeLessThan(at("meena").y);
    // the parents' ring sits over their two daughters
    const ring = (at("mohan").x + at("indu").x + NODE_W) / 2;
    expect(ring).toBeGreaterThan(at("meena").x);
    expect(ring).toBeLessThan(at("prema").x + NODE_W);
    noOverlaps(layout);
  });

  it("gives a wife who married in her own pedigree above her, clear of her husband's", () => {
    // Vikram's tree: his parents above him, his wife Meena (married in) beside him
    const vikram = graph("vikram", [node("vikram", 0), node("rajendra", -1), node("kamla", -1, { person: person("kamla", "female") }), node("meena", 0, { partner: true, person: person("meena", "female"), more_family: true }), node("tara", 1)], [["rajendra", "vikram"], ["kamla", "vikram"], ["vikram", "tara"], ["meena", "tara"]], [["rajendra", "kamla"], ["vikram", "meena"]]);
    const her = graph("meena", [node("meena", 0, { person: person("meena", "female") }), node("mohan", -1), node("indu", -1, { person: person("indu", "female") }), node("prema", 0, { person: person("prema", "female") })], [["mohan", "meena"], ["indu", "meena"], ["mohan", "prema"], ["indu", "prema"]], [["mohan", "indu"]]);
    her.direction = "branch";
    const layout = layoutGraph(mergeBranches(vikram, [{ anchor: "meena", graph: her }]).graph);
    const at = (id: string) => layout.nodes.get(id)!;
    expect(at("mohan").y).toBe(at("rajendra").y);
    expect(at("mohan").x).toBeGreaterThan(at("kamla").x); // her parents on her side
    expect(at("prema").x).toBeGreaterThan(at("meena").x); // her sister further out
    expect(at("meena").x).toBeGreaterThan(at("vikram").x); // the couple is unchanged
    expect(at("indu").x - at("mohan").x).toBe(NODE_W + 48); // her parents stay a couple (COUPLE_GAP)
    // her sister is next on the row, and her parents stand over the middle of the two (ADR-0048)
    expect([...layout.nodes.values()].filter((n) => n.y === at("meena").y && n.x > at("meena").x && n.x < at("prema").x)).toEqual([]);
    expect((at("mohan").x + at("indu").x) / 2).toBeCloseTo((at("meena").x + at("prema").x) / 2, -1);
    noOverlaps(layout);
  });
  it("keeps an expanded sibling's partner adjacent with parallel union records", () => {
    const branch = { ...meena, nodes: [...meena.nodes, node("partner", 0)], unions: [...(meena.unions ?? []), { id: "p1", a: "prema", b: "partner", type: "spouse" as const }, { id: "p2", a: "partner", b: "prema", type: "separated_spouse" as const }] };
    const merged = mergeBranches(base, [{ anchor: "meena", graph: branch }]).graph;
    const layout = layoutGraph(merged);
    const canonical = layoutGraph(mergeBranches(base, [{ anchor: "meena", graph: { ...branch, unions: branch.unions.filter((u) => u.id !== "p2") } }]).graph);
    expect([...layout.nodes].map(([id, n]) => [id, n.x, n.y])).toEqual([...canonical.nodes].map(([id, n]) => [id, n.x, n.y]));
    expect(layout.width).toBe(canonical.width);
    expect(Math.abs(layout.nodes.get("prema")!.x - layout.nodes.get("partner")!.x)).toBe(NODE_W + 48);
    expect(layout.couples.filter((u) => [u.a, u.b].includes("partner"))).toHaveLength(2);
    noOverlaps(layout);
  });

});
