import { describe, expect, it } from "vitest";
import type { FamilyGraphNode } from "../api/types";
import { layoutFamily } from "./familyLayout";
import { routeFamily, routeFamilyUnits, parentRouteKey, unionRouteKey, type FamilyRoute } from "./familyRoutes";
import { familyLines } from "./familyLines";
import { NODE_W, NODE_H } from "./treeLayout";

const node = (id: string, generation = 0): FamilyGraphNode => ({ id, generation, component: 0, person: { id, display_name: id, profile_status: "unknown", sex_at_birth: null } });
function hits(r: FamilyRoute, x: number, y: number) {
  return r.points.slice(1).some((b, i) => {
    const a = r.points[i];
    return a.x === b.x
      ? a.x > x && a.x < x + NODE_W && Math.max(a.y, b.y) > y && Math.min(a.y, b.y) < y + NODE_H
      : a.y > y && a.y < y + NODE_H && Math.max(a.x, b.x) > x && Math.min(a.x, b.x) < x + NODE_W;
  });
}

describe("complete family edge routes", () => {
  it("bridges over individually rendered parallel-parent facts using their actual paths", () => {
    const l = layoutFamily({
      nodes: [node("A"), node("B"), node("C", 1), node("D", 1)],
      edges: [
        { source: "A", target: "C", type: "biological_parent" },
        { source: "B", target: "D", type: "biological_parent" },
        { source: "B", target: "D", type: "adoptive_parent" },
      ], links: [],
    });
    for (const [id, x, y] of [["A", 0, 0], ["B", 300, 0], ["C", 600, 132], ["D", 300, 132]] as const) {
      Object.assign(l.nodes.get(id)!, { x, y });
    }
    const lines = familyLines(l);
    const routed = routeFamilyUnits(l, lines.units, routeFamily(l).parents);
    expect(routed.fallback).toHaveLength(2);
    const bar = routed.paths.find((p) => p.unit.key === "A")!;
    expect(bar.hops).toEqual([386, 398]);
    expect(bar.bar.d).toContain("A6,6");
  });

  it("keeps ordinary siblings attached to the ring when another child has mixed lineage", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B"), node("C", 1), node("D", 1)], edges: [{ source: "A", target: "C", type: "biological_parent" }, { source: "B", target: "C", type: "biological_parent" }, { source: "A", target: "D", type: "biological_parent" }, { source: "B", target: "D", type: "adoptive_parent" }], links: [{ a: "A", b: "B", type: "spouse", kind: "union" }] });
    const routed = routeFamilyUnits(l, familyLines(l).units);
    expect(routed.paths).toHaveLength(1);
    expect(routed.paths[0].unit.ring).toBe(true);
    expect(routed.paths[0].drops.map((d) => d.child.id)).toEqual(["C"]);
    expect(routed.fallback.map((e) => e.target)).toEqual(["D", "D"]);
  });

  it("gives overlapping family bars different heights, and bars that never meet the same one", () => {
    // P's children stand either side of Q's: the two bars must cross each other's space
    const l = layoutFamily({ nodes: [node("P"), node("Q"), node("A", 1), node("B", 1), node("C", 1), node("D", 1)], edges: [["P", "A"], ["P", "B"], ["Q", "C"], ["Q", "D"]].map(([source, target]) => ({ source, target, type: "biological_parent" as const })), links: [] });
    const heights = () => {
      const { paths } = routeFamilyUnits(l, familyLines(l).units);
      return paths.map((p) => p.bar.points[0].y);
    };
    expect(new Set(heights()).size).toBe(1); // side by side: one level line
    const xs = ["A", "C", "B", "D"].map((_, i) => i * 208);
    ["A", "C", "B", "D"].forEach((id, i) => (l.nodes.get(id)!.x = xs[i]));
    expect(new Set(heights()).size).toBe(2);
  });

  it("starts a long couple-to-child route at the ring and avoids intervening cards", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B"), node("C", 1), node("D", 2)], edges: [{ source: "A", target: "C", type: "biological_parent" }, { source: "A", target: "D", type: "biological_parent" }, { source: "B", target: "D", type: "biological_parent" }], links: [{ a: "A", b: "B", type: "spouse", kind: "union" }] });
    const lines = familyLines(l);
    const unit = lines.units.find((u) => u.ring)!;
    const path = routeFamilyUnits(l, lines.units).paths.find((p) => p.unit.ring)!;
    expect(path.trunk.points[0]).toEqual({ x: unit.x, y: unit.y });
    const c = l.nodes.get("C")!;
    for (const route of [path.trunk, path.bar, ...path.drops.map((d) => d.route)]) expect(hits(route, c.x, c.y)).toBe(false);
  });

  it("retains parallel typed parent facts as individually routed fallback edges", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B", 1)], edges: [{ source: "A", target: "B", type: "biological_parent" }, { source: "A", target: "B", type: "adoptive_parent" }], links: [] });
    const routed = routeFamilyUnits(l, familyLines(l).units);
    expect(routed.paths).toHaveLength(0);
    expect(routed.fallback).toHaveLength(2);
  });

  it("separates typed facts even when both parent cards are vertically aligned", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B", 1)], edges: [{ source: "A", target: "B", type: "biological_parent", lineage: "biological" }, { source: "A", target: "B", type: "adoptive_parent", lineage: "legal" }], links: [] });
    expect(new Set([...routeFamily(l).parents.values()].map((p) => p.d)).size).toBe(2);
    const partners = layoutFamily({ nodes: [node("A"), node("B")], edges: [], links: [{ a: "A", b: "B", kind: "union", type: "spouse" }, { a: "A", b: "B", kind: "union", type: "separated_spouse" }] });
    expect(new Set([...routeFamily(partners).unions.values()].map((p) => p.d)).size).toBe(2);
  });

  it("uses different routing heights for unrelated parent sets", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B"), node("C", 1), node("D", 1)], edges: [{ source: "A", target: "C", type: "biological_parent" }, { source: "B", target: "D", type: "biological_parent" }], links: [] });
    const routes = routeFamily(l);
    expect(routes.parents.get(parentRouteKey(l.edges[0]))!.points[1].y).not.toBe(routes.parents.get(parentRouteKey(l.edges[1]))!.points[1].y);
  });

  it("routes a line that skips a generation through a free place, never behind the card there", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B", 1), node("C", 2)], edges: [{ source: "A", target: "B", type: "biological_parent" }, { source: "B", target: "C", type: "biological_parent" }, { source: "A", target: "C", type: "biological_parent" }], links: [] });
    const { paths, width } = routeFamilyUnits(l, familyLines(l).units);
    const b = l.nodes.get("B")!;
    for (const p of paths) for (const r of [p.trunk, p.bar, ...p.drops.map((d) => d.route)]) expect(hits(r, b.x, b.y)).toBe(false);
    expect(width).toBe(l.width); // inside the chart, not round its edge
    // C has two recorded parents on different rows: two lines, arriving side by side
    const ends = paths.flatMap((p) => p.drops.filter((d) => d.child.id === "C").map((d) => d.route.points[1].x));
    expect(new Set(ends).size).toBe(2);
  });

  it("draws non-adjacent partners above the cards and retains parallel union types", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B"), node("C"), node("D")], edges: [], links: ["B", "C", "D"].map((b) => ({ a: "A", b, kind: "union", type: "spouse" })) });
    const paths = routeFamily(l);
    for (const c of l.couples) {
      const p = paths.unions.get(unionRouteKey(c))!;
      for (const n of l.nodes.values()) if (n.node.id !== c.a && n.node.id !== c.b) expect(hits(p, n.x, n.y)).toBe(false);
    }
    const parallel = routeFamily({ ...l, couples: [...l.couples, { ...l.couples[0], type: "separated_spouse" }] });
    expect(parallel.unions.size).toBe(4);
  });
});
