/**
 * The focused charts (ancestors, descendants, the family around one person): which people are shown,
 * and where. Positions come from the engine every family chart shares (`familyEngine.ts`, ADR-0048).
 * Nothing is fetched or invented here: only nodes the API returned are laid out, each exactly once.
 */
import type { GraphEdge, GraphNode, GraphOut } from "../api/types";
import { CARD_W, PARTNER_GAP, SIBLING_GAP, arrange, parentGroups, type EngineEdge } from "./familyEngine";
import { spaceRows } from "./familyRoutes";

export const NODE_W = CARD_W;
export const NODE_H = 68;
export const H_GAP = SIBLING_GAP;
/** From one generation to the next; a crowded chart uses more (`Layout.rowH`), the same for every row. */
export const ROW_H = 132;
/** Between two partners: room for the marriage ring the chart draws between them (ADR-0037). */
export const COUPLE_GAP = PARTNER_GAP;

export interface LaidOutNode {
  node: GraphNode;
  x: number; // left
  y: number; // top
  children: string[]; // layout children (next generation away from root)
  hiddenDescendants: number;
  /** The partner whose control folds the children they share. */
  foldWith?: string; // count collapsed away
  collapsed: boolean;
}

export interface Layout {
  nodes: Map<string, LaidOutNode>;
  edges: GraphEdge[];
  /** `start_year`: the recorded year of the marriage, when the viewer may see it (ADR-0037). */
  couples: { a: string; b: string; type: string; start_year?: number | null }[];
  width: number;
  height: number;
  rows: Map<number, string[]>; // generation -> node ids ordered left→right
  rootId: string;
  /** Whose father's and mother's families have the two fixed line colours, if not the root's. */
  linesOf?: string | null;
  /** The whole tree has no starting person: `rootId` is then only where keyboard focus starts. */
  noRootHighlight?: boolean;
  /** Complete-family layout only: recorded sibling / "other" links, drawn as a dotted arc. */
  links?: { a: string; b: string; kind: string }[];
  /** Complete-family layout only: one box per connected group (never joined to another). */
  groups?: { index: number; x: number; y: number; width: number; height: number; people: number; /** Left edge of the free strip for links between different rows. */ channel?: number }[];
  /** Rigid person/partner units in complete-family layouts, used by constrained arrangement. */
  blocks?: readonly (readonly string[])[];
  /** Two recorded parents of the same child with no recorded marriage: joined by a single plain line. */
  ties?: { a: string; b: string }[];
  /** The oldest generation of each group, people in closed branches included: it is counted as 1. */
  oldest?: ReadonlyMap<number | undefined, number>;
  /** Row height when the lines between generations need more room than `ROW_H`. */
  rowH?: number;
  /** For a family whose line skips a generation: the free x at each row (by y) it passes. */
  corridors?: Map<string, Map<number, number>>;
}

/** What makes two parent facts "the same kind" of line; an unmarked lineage means the type's usual one. */
export function lineKind(e: { type: string; lineage?: string | null }): string {
  const usual: Record<string, string> = { biological_parent: "biological", adoptive_parent: "legal", step_parent: "social", foster_parent: "social" };
  return `${e.type}:${e.lineage ?? usual[e.type] ?? ""}`;
}
export const engineEdges = (edges: readonly GraphEdge[]): EngineEdge[] => edges.map((e) => ({ source: e.source, target: e.target, kind: lineKind(e) }));
export const enginePerson = (n: GraphNode, gen = n.generation) => ({ id: n.id, gen, sex: n.person?.sex_at_birth, year: n.person?.birth_year });

/** Parents who share a child but have no recorded union between them (ADR-0048). */
export function coParents(edges: readonly GraphEdge[], couples: readonly { a: string; b: string }[], gen: (id: string) => number | undefined): { a: string; b: string }[] {
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const married = new Set(couples.map((c) => key(c.a, c.b)));
  const of = new Map<string, EngineEdge[]>();
  for (const e of engineEdges(edges)) {
    const p = gen(e.source), c = gen(e.target);
    if (p === undefined || c === undefined || p >= c) continue;
    const row = `${e.target}@${p}`;
    of.set(row, [...(of.get(row) ?? []), e]);
  }
  const out = new Map<string, { a: string; b: string }>();
  for (const row of of.values()) {
    for (const g of parentGroups(row, (a, b) => married.has(key(a, b)))) {
      if (g.length < 2 || married.has(key(g[0].source, g[1].source))) continue;
      const [a, b] = [g[0].source, g[1].source].sort();
      out.set(key(a, b), { a, b });
    }
  }
  return [...out.values()];
}

/**
 * Who carries the fold control when partners have the same children: the one born into the family
 * shown, else the one on the left. One control per couple, not one on each card.
 */
export function foldHolders(outward: ReadonlyMap<string, string[]>, couples: Iterable<readonly [string, string]>, hasParents: (id: string) => boolean, x: ReadonlyMap<string, number>): { children: Map<string, string[]>; foldWith: Map<string, string> } {
  const out = new Map(outward);
  const foldWith = new Map<string, string>();
  for (const [a, b] of couples) {
    const ka = out.get(a) ?? [], kb = out.get(b) ?? [];
    if (!ka.length || !kb.length) continue;
    const first = hasParents(a) !== hasParents(b) ? hasParents(a) : (x.get(a) ?? 0) <= (x.get(b) ?? 0);
    const [keep, other, kept, others] = first ? [a, b, ka, kb] : [b, a, kb, ka];
    const [gone, holder] = others.every((k) => kept.includes(k)) ? [other, keep] : kept.every((k) => others.includes(k)) ? [keep, other] : [null, null];
    if (!gone || !holder) continue;
    out.set(gone, []);
    foldWith.set(gone, holder);
  }
  return { children: out, foldWith };
}

export function layoutGraph(graph: GraphOut, collapsed: ReadonlySet<string> = new Set()): Layout {
  const all = new Map(graph.nodes.map((n) => [n.id, n]));
  const rootId = String(graph.root_id);
  const upward = graph.direction === "ancestors";
  // Away from the root: a child's parents above the root's row, a parent's children from it down.
  const outward = new Map<string, string[]>();
  for (const e of graph.edges) {
    const p = all.get(e.source), c = all.get(e.target);
    if (!p || !c || p === c) continue;
    const up = upward || (graph.direction !== "descendants" && c.generation <= 0 && p.generation < c.generation);
    const [from, to] = up ? [c.id, p.id] : [p.id, c.id];
    outward.set(from, [...new Set([...(outward.get(from) ?? []), to])]);
  }
  const unions = (graph.unions ?? []).map((u) => ({ a: String(u.a), b: String(u.b), type: String(u.type ?? "spouse"), start_year: u.start_year ?? null })).filter((u) => all.has(u.a) && all.has(u.b));
  const allTies = coParents(graph.edges, unions, (id) => all.get(id)?.generation);
  const { shown, counts } = fold([...all.keys()], graph.edges, [...unions, ...allTies], outward, collapsed, all.has(rootId) ? rootId : null);

  const nodes = graph.nodes.filter((n) => shown.has(n.id));
  const edges = graph.edges.filter((e) => shown.has(e.source) && shown.has(e.target));
  const couples = unions.filter((u) => shown.has(u.a) && shown.has(u.b));
  const ties = allTies.filter((u) => shown.has(u.a) && shown.has(u.b));
  const pairs = [...couples, ...ties];
  const gens = nodes.map((n) => n.generation);
  const min = Math.min(...gens), max = Math.max(...gens);
  // unconnected people (the older "complete" graph) stand beside the family, never among it
  const parts = components(nodes.map((n) => n.id), edges, pairs);
  parts.sort((a, b) => Number(b.has(rootId)) - Number(a.has(rootId)) || b.size - a.size);
  const x = new Map<string, number>();
  const corridors = new Map<string, Map<number, number>>();
  let left = 0;
  for (const part of parts) {
    const r = arrange(nodes.filter((n) => part.has(n.id)).map((n) => enginePerson(n)), engineEdges(edges.filter((e) => part.has(e.source))), pairs.filter((u) => part.has(u.a)).map((u) => [u.a, u.b] as const), graph.direction === "family" ? 0 : undefined);
    for (const [id, at] of r.x) x.set(id, left + at);
    for (const [key, own] of r.corridors) corridors.set(key, new Map([...own].map(([g, at]) => [(g - min) * ROW_H, left + at])));
    left += r.width + COUPLE_GAP;
  }
  const hasParents = new Set(edges.map((e) => e.target));
  const { children, foldWith } = foldHolders(outward, pairs.map((u) => [u.a, u.b] as const), (id) => hasParents.has(id), x);
  const out = new Map<string, LaidOutNode>();
  const rows = new Map<number, string[]>();
  for (const n of nodes) {
    out.set(n.id, { node: n, x: x.get(n.id)!, y: (n.generation - min) * ROW_H, children: children.get(n.id) ?? [], foldWith: foldWith.get(n.id), collapsed: collapsed.has(n.id), hiddenDescendants: counts.get(n.id) ?? 0 });
    rows.set(n.generation, [...(rows.get(n.generation) ?? []), n.id]);
  }
  for (const [g, ids] of rows) rows.set(g, ids.sort((p, q) => out.get(p)!.x - out.get(q)!.x));
  return spaceRows({ nodes: out, rows, rootId, edges, couples, ties, corridors, width: Math.max(NODE_W, left - COUPLE_GAP), height: (nodes.length ? max - min : 0) * ROW_H + NODE_H });
}

/** Connected groups of people. */
export function components(ids: readonly string[], edges: readonly { source: string; target: string }[], pairs: readonly { a: string; b: string }[]): Set<string>[] {
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  const tie = (a: string, b: string) => {
    if (!next.has(a) || !next.has(b)) return;
    next.get(a)!.push(b);
    next.get(b)!.push(a);
  };
  edges.forEach((e) => tie(e.source, e.target));
  pairs.forEach((p) => tie(p.a, p.b));
  const seen = new Set<string>();
  const out: Set<string>[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const part = new Set([id]);
    for (const at of part) for (const to of next.get(at)!) part.add(to);
    part.forEach((p) => seen.add(p));
    out.push(part);
  }
  return out;
}

/**
 * Folded branches. Folding a person hides everyone beyond them (`outward`) and whoever is then no
 * longer joined to the family by anyone still shown, such as a hidden son's wife and her parents.
 * With a `root` the family is what stays joined to the root; without one, to the folded person.
 */
export function fold(
  ids: readonly string[],
  edges: readonly { source: string; target: string }[],
  pairs: readonly { a: string; b: string }[],
  outward: ReadonlyMap<string, string[]>,
  collapsed: ReadonlySet<string>,
  root: string | null,
): { shown: Set<string>; counts: Map<string, number> } {
  let shown = new Set(ids);
  const counts = new Map<string, number>();
  for (const id of collapsed) {
    if (!shown.has(id)) continue;
    const beyond = new Set(outward.get(id) ?? []);
    for (const at of beyond) for (const to of outward.get(at) ?? []) beyond.add(to);
    beyond.delete(id);
    if (root) beyond.delete(root);
    const before = components([...shown], edges, pairs).find((part) => part.has(id))!;
    const left = [...before].filter((p) => !beyond.has(p));
    const anchor = root && before.has(root) ? root : id;
    const kept = components(left, edges, pairs).find((part) => part.has(anchor))!;
    kept.add(id);
    counts.set(id, before.size - kept.size);
    shown = new Set([...shown].filter((p) => !before.has(p) || kept.has(p)));
  }
  return { shown, counts };
}

/** Keyboard navigation target: nearest node in the adjacent row (Up/Down) or the neighbour in the row (Left/Right). */
export function neighbour(layout: Layout, fromId: string, key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"): string | null {
  const from = layout.nodes.get(fromId);
  if (!from) return null;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    // the same visual row; by position, so it also works where several groups share a row
    let best: LaidOutNode | null = null;
    for (const n of layout.nodes.values()) {
      if (n.y !== from.y || n === from) continue;
      if (key === "ArrowLeft" ? n.x >= from.x : n.x <= from.x) continue;
      if (!best || Math.abs(n.x - from.x) < Math.abs(best.x - from.x)) best = n;
    }
    return best?.node.id ?? null;
  }
  // Up = visually above (smaller y). Ancestor rows have more negative generations.
  const ys = [...new Set([...layout.nodes.values()].map((n) => n.y))].filter((y) => key === "ArrowUp" ? y < from.y : y > from.y);
  const targetY = key === "ArrowUp" ? Math.max(...ys) : Math.min(...ys);
  const candidates = [...layout.nodes.values()].filter((n) => n.y === targetY);
  if (!candidates.length) return null;
  const cx = from.x;
  candidates.sort((a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx) || a.node.id.localeCompare(b.node.id));
  return candidates[0].node.id;
}
