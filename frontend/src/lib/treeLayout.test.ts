import { describe, expect, it } from "vitest";
import type { GraphOut } from "../api/types";
import { familyLines } from "./familyLines";
import { COUPLE_GAP, NODE_W, ROW_H, layoutGraph } from "./treeLayout";

type Sex = "male" | "female";
const node = (id: string, generation: number, sex: Sex, birth: number, partner = false) => ({
  id,
  generation,
  partner,
  hidden: false,
  person: { id, display_name: id, profile_status: "deceased" as const, sex_at_birth: sex, birth_year: birth },
});
const edge = (source: string, target: string) => ({ source, target, type: "biological_parent" as const, lineage: "biological" as const });
const union = (a: string, b: string) => ({ id: `${a}+${b}`, a, b, type: "spouse" as const });

/**
 * A User Family Tree shaped like the one reported: the mother's parents are older than the
 * father's, and in each couple the wife is older or listed first, so a birth-year grid put the
 * wife's parents on the left and wives left of their husbands.
 */
const userTree = (over: Partial<GraphOut> = {}): GraphOut =>
  ({
    root_id: "Manish",
    direction: "family",
    depth: 4,
    truncated: false,
    nodes: [
      node("Singhasan", -3, "male", 1880),
      node("Bacha", -2, "female", 1898),
      node("Garjan", -2, "male", 1899),
      node("Baleshwar", -2, "male", 1905),
      node("Parichha", -2, "female", 1910),
      node("Lalmunni", -1, "female", 1930),
      node("Duryodhan", -1, "male", 1932),
      node("Manish", 0, "male", 1960),
      node("Hemlata", 0, "female", 1962, true),
      node("Saanvi", 1, "female", 1990),
    ],
    edges: [
      edge("Singhasan", "Baleshwar"),
      edge("Bacha", "Lalmunni"),
      edge("Garjan", "Lalmunni"),
      edge("Baleshwar", "Duryodhan"),
      edge("Parichha", "Duryodhan"),
      edge("Lalmunni", "Manish"),
      edge("Duryodhan", "Manish"),
      edge("Manish", "Saanvi"),
      edge("Hemlata", "Saanvi"),
    ],
    unions: [union("Bacha", "Garjan"), union("Parichha", "Baleshwar"), union("Lalmunni", "Duryodhan"), union("Manish", "Hemlata")],
    ...over,
  }) as GraphOut;

describe("User Family Tree layout (ADR-0037)", () => {
  const layout = layoutGraph(userTree());
  const x = (id: string) => layout.nodes.get(id)!.x;
  const y = (id: string) => layout.nodes.get(id)!.y;

  it("puts the husband's parents on the left and the wife's parents on the right", () => {
    expect(x("Baleshwar")).toBeLessThan(x("Garjan"));
    expect(x("Parichha")).toBeLessThan(x("Bacha"));
    // the father's whole side is left of the mother's whole side
    expect(Math.max(x("Baleshwar"), x("Parichha"), x("Duryodhan"))).toBeLessThan(Math.min(x("Garjan"), x("Bacha"), x("Lalmunni")));
  });

  it("stands every husband on the left of his wife, close enough for the ring", () => {
    for (const [h, w] of [["Baleshwar", "Parichha"], ["Garjan", "Bacha"], ["Duryodhan", "Lalmunni"], ["Manish", "Hemlata"]]) {
      expect(x(w) - x(h)).toBe(NODE_W + COUPLE_GAP);
      expect(y(w)).toBe(y(h));
    }
  });

  it("keeps one row per generation, oldest at the top, and no cards overlapping", () => {
    expect(y("Singhasan")).toBe(0);
    expect(y("Baleshwar")).toBe(ROW_H);
    expect(y("Manish")).toBe(3 * ROW_H);
    expect(y("Saanvi")).toBe(4 * ROW_H);
    for (const ids of layout.rows.values()) {
      for (let i = 1; i < ids.length; i++) expect(x(ids[i]) - x(ids[i - 1])).toBeGreaterThanOrEqual(NODE_W + 24);
    }
    expect(Math.min(...[...layout.nodes.values()].map((n) => n.x))).toBe(0);
  });

  it("stands a lone parent straight above and each child below their parents' ring", () => {
    expect(x("Singhasan")).toBe(x("Baleshwar"));
    const lines = familyLines(layout);
    const unit = (child: string) => lines.units.find((u) => u.children.some((c) => c.id === child))!;
    expect(unit("Duryodhan").ring).toBe(true);
    expect(unit("Lalmunni").ring).toBe(true);
    // the root hangs straight below their parents' ring
    expect(x("Manish") + NODE_W / 2).toBe(unit("Manish").x);
  });

  it("puts a husband left of a daughter at the root, too", () => {
    const l = layoutGraph(
      userTree({
        root_id: "Saanvi",
        nodes: [node("Manish", -1, "male", 1960), node("Hemlata", -1, "female", 1962), node("Saanvi", 0, "female", 1990), node("Rohit", 0, "male", 1988, true)],
        edges: [edge("Hemlata", "Saanvi"), edge("Manish", "Saanvi")],
        unions: [union("Hemlata", "Manish"), union("Saanvi", "Rohit")],
      }),
    );
    expect(l.nodes.get("Rohit")!.x + NODE_W + COUPLE_GAP).toBe(l.nodes.get("Saanvi")!.x);
    expect(l.nodes.get("Manish")!.x + NODE_W + COUPLE_GAP).toBe(l.nodes.get("Hemlata")!.x);
  });

  it("collapses an ancestor's own parents and keeps everyone else", () => {
    const l = layoutGraph(userTree(), new Set(["Duryodhan"]));
    expect(l.nodes.has("Baleshwar")).toBe(false);
    expect(l.nodes.has("Singhasan")).toBe(false);
    expect(l.nodes.get("Duryodhan")!.hiddenDescendants).toBe(3);
    expect(l.nodes.has("Garjan")).toBe(true);
    expect(l.nodes.get("Duryodhan")!.x).toBeLessThan(l.nodes.get("Lalmunni")!.x);
  });

  it("still lays out a person the pedigree does not reach (an ancestor's other spouse)", () => {
    const l = layoutGraph(
      userTree({
        nodes: [...userTree().nodes, node("Second", -2, "female", 1915, true)],
        unions: [...(userTree().unions ?? []), union("Baleshwar", "Second")],
      }),
    );
    const row = l.rows.get(-2)!;
    expect(row).toContain("Second");
    for (let i = 1; i < row.length; i++) expect(l.nodes.get(row[i])!.x - l.nodes.get(row[i - 1])!.x).toBeGreaterThanOrEqual(NODE_W);
  });
});
