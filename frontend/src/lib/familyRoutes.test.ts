import { describe, expect, it } from "vitest";
import type { FamilyGraphNode } from "../api/types";
import { layoutFamily } from "./familyLayout";
import { routeFamily, parentRouteKey, unionRouteKey, type FamilyRoute } from "./familyRoutes";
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

  it("routes a skipped-generation edge around the intervening card", () => {
    const l = layoutFamily({ nodes: [node("A"), node("B", 1), node("C", 2)], edges: [{ source: "A", target: "B", type: "biological_parent" }, { source: "B", target: "C", type: "biological_parent" }, { source: "A", target: "C", type: "biological_parent" }], links: [] });
    const path = routeFamily(l).parents.get(parentRouteKey(l.edges[2]))!;
    const b = l.nodes.get("B")!;
    expect(hits(path, b.x, b.y)).toBe(false);
    expect(Math.max(...path.points.map((p) => p.x))).toBeLessThan(l.width);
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
