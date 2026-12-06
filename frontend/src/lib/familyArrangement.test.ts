import { describe, expect, it } from "vitest";
import { layoutFamily } from "./familyLayout";
import { arrangeFamilyLayout, moveFamilyBlock } from "./familyArrangement";
import { NODE_W } from "./treeLayout";
import type { FamilyGraphNode } from "../api/types";

const node = (id: string, generation = 0, component = 0): FamilyGraphNode => ({ id, generation, component, person: { id, display_name: id, profile_status: "unknown", sex_at_birth: null } });
const base = () => layoutFamily({ nodes: [node("A"), node("B"), node("C"), node("D", 1), node("E", 0, 1)], edges: [{ source: "A", target: "D", type: "biological_parent" }], links: [{ a: "A", b: "B", type: "spouse", kind: "union" }] });

describe("complete-family arrangement", () => {
  it("moves a rigid couple together, preserving generation, component and non-overlap", () => {
    const l = base();
    const before = l.nodes.get("A")!, b = l.nodes.get("B")!;
    const preferred = moveFamilyBlock(l, {}, "A", 1e6);
    expect(preferred.B.x - preferred.A.x).toBe(b.x - before.x);
    const moved = arrangeFamilyLayout(l, preferred);
    for (const [id, n] of moved.nodes) {
      expect(n.y).toBe(l.nodes.get(id)!.y);
      const group = l.groups!.find((g) => g.index === (id === "E" ? 1 : 0))!;
      expect(n.x).toBeGreaterThanOrEqual(group.x);
      expect(n.x + NODE_W).toBeLessThanOrEqual(group.x + group.width);
    }
    expect(moved.nodes.get("B")!.x - moved.nodes.get("A")!.x).toBe(b.x - before.x);
    const row = [...moved.nodes.values()].filter((n) => n.y === before.y && n.node.id !== "E").sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) expect(row[i].x - row[i - 1].x).toBeGreaterThanOrEqual(NODE_W + 24);
    expect(moved.nodes.get("C")!.x).toBeLessThan(moved.nodes.get("A")!.x);
  });

  it("ignores saved y overrides and cannot collide with another component", () => {
    const l = base();
    const moved = arrangeFamilyLayout(l, { A: { x: -10000, y: 99999 }, D: { x: 10000, y: 0 } });
    expect(moved.nodes.get("A")!.y).toBe(l.nodes.get("A")!.y);
    expect(moved.nodes.get("D")!.y).toBe(l.nodes.get("D")!.y);
    expect(moved.nodes.get("E")).toEqual(l.nodes.get("E"));
    for (const n of moved.nodes.values()) expect(moved.rows.get(n.y)).toContain(n.node.id);
  });
});
