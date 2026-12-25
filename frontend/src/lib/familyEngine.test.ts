import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FamilyGraphEdge, FamilyGraphLink, FamilyGraphNode, FamilyOut, GraphOut } from "../api/types";
import { closeFamily, isSlot } from "./closeFamily";
import { layoutFamily } from "./familyLayout";
import { familyLines } from "./familyLines";
import { routeFamily, routeFamilyUnits, type FamilyRoute } from "./familyRoutes";
import { NODE_H, NODE_W, ROW_H, layoutGraph, type Layout } from "./treeLayout";

const TAG_H = 24; // "Son" / "Daughter" above a card
const person = (id: string, sex: "male" | "female" | null = null, birth: number | null = null) => ({ id, display_name: id, profile_status: "unknown" as const, sex_at_birth: sex, birth_year: birth });
const node = (id: string, generation: number, sex: "male" | "female" | null = null, birth: number | null = null): FamilyGraphNode => ({ id, generation, component: 0, hidden: false, person: person(id, sex, birth) }) as FamilyGraphNode;
const parent = (source: string, target: string, lineage: string | null = "biological", type = "biological_parent") => ({ source, target, type, lineage }) as FamilyGraphEdge;
const union = (a: string, b: string): FamilyGraphLink => ({ a, b, kind: "union", type: "spouse" });

/** A made-up family: each couple has two to four children, most marry in, some marry a cousin. */
function family(generations: number, size: number, marriages: boolean) {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const nodes: FamilyGraphNode[] = [], edges: FamilyGraphEdge[] = [], links: FamilyGraphLink[] = [];
  const add = (g: number, sex: "male" | "female") => {
    const n = node(`p${String(nodes.length).padStart(4, "0")}`, g, sex, 1750 + g * 27 + Math.floor(rnd() * 12));
    nodes.push(n);
    return n.id;
  };
  let couples: [string, string][] = [[add(0, "male"), add(0, "female")]];
  if (marriages) links.push(union(...couples[0]));
  for (let g = 1; g < generations && nodes.length < size; g++) {
    const born: { id: string; of: number; sex: string }[] = [];
    couples.forEach(([a, b], of) => {
      for (let k = 2 + Math.floor(rnd() * 2.5); k > 0 && nodes.length < size; k--) {
        const sex = rnd() < 0.5 ? "male" : "female";
        const id = add(g, sex);
        born.push({ id, of, sex });
        edges.push(parent(a, id), parent(b, id, k % 2 ? "biological" : null));
      }
    });
    const taken = new Set<string>();
    const next: [string, string][] = [];
    for (const c of born) {
      if (taken.has(c.id) || rnd() < 0.3 || nodes.length >= size) continue;
      const cousin = rnd() < 0.15 ? born.find((o) => !taken.has(o.id) && o.of !== c.of && o.sex !== c.sex) : undefined;
      const mate = cousin?.id ?? add(g, c.sex === "male" ? "female" : "male");
      taken.add(c.id).add(mate);
      next.push(c.sex === "male" ? [c.id, mate] : [mate, c.id]);
      if (marriages) links.push(union(c.id, mate));
    }
    couples = next;
  }
  return { nodes, edges, links };
}

const drawn = (layout: Layout) => {
  const lines = familyLines(layout);
  const routes = routeFamily(layout);
  return { lines, routes, ...routeFamilyUnits(layout, lines.units, routes.parents) };
};
const segments = (r: FamilyRoute) => r.points.slice(1).map((b, i) => ({ a: r.points[i], b }));

/** Every rule the picture must keep, whatever the family. */
function check(layout: Layout, facts: readonly { source: string; target: string }[]) {
  const nodes = [...layout.nodes.values()];
  // everyone once, nobody on top of anyone
  for (const row of new Set(nodes.map((n) => n.y))) {
    const xs = nodes.filter((n) => n.y === row).map((n) => n.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(NODE_W + 23.5);
  }
  const d = drawn(layout);
  const cardAt = (x: number, y: number) => nodes.find((n) => x > n.x + 0.5 && x < n.x + NODE_W - 0.5 && y > n.y + 0.5 && y < n.y + NODE_H - 0.5);
  // exactly the recorded parent facts are drawn: no more, no fewer
  const shown = [...d.paths.flatMap((p) => p.drops.flatMap((c) => c.child.edges)), ...d.fallback, ...d.lines.stray].map((e) => `${e.source}>${e.target}`);
  expect([...new Set(shown)].sort()).toEqual([...new Set(facts.map((e) => `${e.source}>${e.target}`))].sort());
  for (const p of d.paths) {
    // a line ends on the card of the child it belongs to, and never crosses another card
    for (const c of p.drops) {
      const n = layout.nodes.get(c.child.id)!;
      const end = c.route.points[c.route.points.length - 1];
      expect(end.y).toBe(n.y);
      expect(Math.abs(end.x - n.x - NODE_W / 2)).toBeLessThanOrEqual(15);
    }
    for (const r of [p.trunk, p.bar, ...p.drops.map((c) => c.route)]) {
      for (const { a, b } of segments(r)) {
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 20));
        for (let i = 0; i <= steps; i++) expect(cardAt(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps)).toBeUndefined();
      }
    }
    // …and a bar stays above the tags of the row below it
    const y = p.bar.points[0].y;
    for (const n of nodes) if (n.y > y && n.x < p.bar.points[1].x && n.x + NODE_W > p.bar.points[0].x) expect(n.y - y).toBeGreaterThan(TAG_H);
  }
  // no two families' bars run along each other: the "double lines"
  const bars = d.paths.map((p) => ({ y: p.bar.points[0].y, lo: p.bar.points[0].x, hi: p.bar.points[1].x }));
  bars.forEach((a, i) => bars.slice(i + 1).forEach((b) => a.lo < b.hi && b.lo < a.hi && expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(6)));
  return d;
}

describe("one line per family (ADR-0048)", () => {
  it("hangs children once from two parents who have no marriage recorded, joined by a single tie", () => {
    const l = layoutFamily({ nodes: [node("A", 0), node("B", 0), node("C", 1), node("D", 1)], edges: ["C", "D"].flatMap((c) => [parent("A", c), parent("B", c)]), links: [] });
    const { lines, paths, fallback, routes } = drawn(l);
    expect(lines.units).toHaveLength(1);
    expect(lines.units[0]).toMatchObject({ tie: true, ring: false, beside: true });
    expect(paths).toHaveLength(1);
    expect(paths[0].drops).toHaveLength(2);
    expect(fallback).toEqual([]);
    // the tie is not a marriage: nothing is added to the recorded couples
    expect(l.couples).toEqual([]);
    expect(l.ties).toEqual([{ a: "A", b: "B" }]);
    expect(routes.unions.size).toBe(1);
  });

  it("treats a birth parent with no lineage noted like any birth parent, but keeps an adoptive one apart", () => {
    const lay = (e: FamilyGraphEdge) => drawn(layoutFamily({ nodes: [node("A", 0), node("B", 0), node("C", 1)], edges: [parent("A", "C"), e], links: [union("A", "B")] }));
    expect(lay(parent("B", "C", null)).fallback).toEqual([]);
    expect(lay(parent("B", "C", "legal", "adoptive_parent")).fallback).toHaveLength(2);
  });

  it("joins partners who cannot stand together above the cards between them", () => {
    const wives = ["W1", "W2", "W3"];
    const l = layoutFamily({ nodes: [node("H", 0, "male"), ...wives.map((w) => node(w, 0, "female")), ...wives.map((w) => node(`c${w}`, 1))], edges: wives.flatMap((w) => [parent("H", `c${w}`), parent(w, `c${w}`)]), links: wives.map((w) => union("H", w)) });
    const d = check(l, l.edges);
    expect(d.paths).toHaveLength(3);
    expect(d.routes.unions.size).toBe(3);
    const top = Math.min(...[...d.routes.unions.values()].flatMap((r) => r.points.map((p) => p.y)));
    expect(top).toBeLessThan(-TAG_H);
  });
});

describe("large families", () => {
  for (const [name, generations, size, marriages] of [
    ["40 people, no marriages recorded", 6, 40, false],
    ["150 people in 10 generations", 10, 150, true],
    ["150 people in 10 generations, no marriages recorded", 10, 150, false],
  ] as const) {
    it(`keeps every rule: ${name}`, () => {
      const data = family(generations, size, marriages);
      const l = layoutFamily(data);
      expect(l.nodes.size).toBe(data.nodes.length);
      const d = check(l, data.edges);
      // partners side by side, husband on the left; one unit for each pair of parents
      for (const u of data.links) expect(Math.abs(l.nodes.get(u.a)!.x - l.nodes.get(u.b)!.x)).toBe(232);
      const pairs = new Set(data.nodes.flatMap((n) => { const p = data.edges.filter((e) => e.target === n.id).map((e) => e.source).sort(); return p.length ? [p.join("|")] : []; }));
      expect(d.lines.units).toHaveLength(pairs.size);
      // generations evenly spaced
      const ys = [...new Set([...l.nodes.values()].map((n) => n.y))].sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeCloseTo(l.rowH ?? ROW_H, 0);
    });
  }

  it("centres a couple over their children and gives the same picture whatever order the data comes in", () => {
    const data = family(4, 30, true);
    const a = layoutFamily(data);
    const b = layoutFamily({ nodes: [...data.nodes].reverse(), edges: [...data.edges].reverse(), links: [...data.links].reverse() });
    for (const [id, n] of a.nodes) expect(b.nodes.get(id)).toMatchObject({ x: n.x, y: n.y });
    const top = familyLines(a).units.find((u) => a.nodes.get(u.parents[0])!.y === 0)!;
    const xs = top.children.map((c) => a.nodes.get(c.id)!.x + NODE_W / 2);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(top.x, -1);
  });
});

describe("folding branches", () => {
  const data = { nodes: [node("G", 0, "male"), node("W", 0, "female"), node("S", 1, "male"), node("SW", 1, "female"), node("SWF", 0, "male"), node("D", 1, "female"), node("K", 2)], edges: [parent("G", "S"), parent("W", "S"), parent("G", "D"), parent("W", "D"), parent("S", "K"), parent("SW", "K"), parent("SWF", "SW")], links: [union("G", "W"), union("S", "SW")] };

  it("offers one control per couple and hides the branch with those who joined only through it", () => {
    const open = layoutFamily(data);
    expect(open.nodes.get("G")!.children).toEqual(["S", "D"]);
    expect(open.nodes.get("W")).toMatchObject({ children: [], foldWith: "G" });
    const folded = layoutFamily(data, new Set(["G"]));
    expect([...folded.nodes.keys()].sort()).toEqual(["G", "W"]);
    expect(folded.nodes.get("G")).toMatchObject({ collapsed: true, hiddenDescendants: 5 });
    // a smaller branch leaves the rest, the in-laws included
    expect([...layoutFamily(data, new Set(["S"])).nodes.keys()].sort()).toEqual(["D", "G", "S", "SW", "SWF", "W"]);
  });

  it("keeps two parents with no marriage recorded together when their children are folded away", () => {
    const l = layoutFamily({ ...data, links: [] }, new Set(["G"]));
    expect([...l.nodes.keys()].sort()).toEqual(["G", "W"]);
    expect(l.ties).toHaveLength(1);
  });

  it("folds ancestors upwards and descendants downwards in the focused charts", () => {
    const graph = (direction: string, root: string) => ({ root_id: root, direction, depth: 9, truncated: false, nodes: data.nodes.filter((n) => n.id !== "D"), edges: data.edges.filter((e) => e.target !== "D"), unions: data.links }) as unknown as GraphOut;
    expect([...layoutGraph(graph("ancestors", "K"), new Set(["S"])).nodes.keys()].sort()).toEqual(["K", "S", "SW", "SWF"]);
    expect([...layoutGraph(graph("descendants", "G"), new Set(["G"])).nodes.keys()].sort()).toEqual(["G", "W"]);
  });
});

describe("close family", () => {
  const rel = (p: ReturnType<typeof person> | null, type = "biological_parent") => ({ person: p, relationship_type: type, hidden: !p });
  const f = { person: person("me", "male", 1980), parents: [rel(person("dad", "male", 1950)), rel(person("mum", "female", 1952))], unions: [], other_children: [rel(person("kid", null, 2010))], siblings: [{ ...rel(person("half", null, 1990)), kind: "half" }, { ...rel(person("noted", null, 1985)), kind: "explicit" }] } as unknown as FamilyOut;
  const branch = { root_id: "me", direction: "branch", nodes: [], unions: [], edges: [parent("dad", "me"), parent("mum", "me"), parent("dad", "half")] } as unknown as GraphOut;

  it("hangs a half sibling only from the parent they share, and never invents a marriage", () => {
    const { layout } = closeFamily(f, [branch], "none");
    const d = check(layout, [["dad", "me"], ["mum", "me"], ["dad", "half"], ["me", "kid"]].map(([source, target]) => ({ source, target })));
    expect(d.lines.units.find((u) => u.children.some((c) => c.id === "half"))!.parents).toEqual(["dad"]);
    expect(layout.couples).toEqual([]);
    // a sibling noted without shared parents is linked to the person, not to the parents
    expect(layout.links).toEqual([expect.objectContaining({ a: "me", b: "noted" })]);
  });

  it("puts the empty places where the relative would stand, without a marriage line", () => {
    const { layout, slots } = closeFamily({ ...f, parents: f.parents.slice(0, 1) }, [undefined], "all");
    expect([...slots.values()].map((s) => s.label).sort()).toEqual(["addChild", "addMother", "addSibling", "addSpouse"]);
    expect(layout.nodes.get("slot:2-mother")!.x - layout.nodes.get("dad")!.x).toBe(232);
    expect(layout.couples).toEqual([]);
    expect(layout.ties!.filter((t) => isSlot(t.a) || isSlot(t.b))).toHaveLength(2);
    // the line starts at the parent who is recorded, not between them and the empty place
    const unit = familyLines(layout).units.find((u) => u.children.some((c) => c.id === "me"))!;
    expect(unit.parents).toEqual(["dad"]);
    expect(unit.x).toBe(layout.nodes.get("dad")!.x + NODE_W / 2);
  });
});

it("the server's renderer draws with the same engine as the app", () => {
  expect(readFileSync("../renderer/src/familyEngine.ts", "utf8")).toBe(readFileSync("src/lib/familyEngine.ts", "utf8"));
});
