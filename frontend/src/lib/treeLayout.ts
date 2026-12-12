/**
 * Layered ("generation rows") layout for ancestor / descendant graphs from the API.
 *
 * The API returns a DAG (people can appear via several lines — pedigree collapse). We derive a
 * spanning tree from the root by BFS (first discovery wins) for positioning, then draw every API
 * edge. Subtree widths are computed bottom-up and each node is centred over its layout children
 * (a simplified tidy-tree). Nothing is fetched or invented here: only nodes the API returned are laid out.
 */
import type { GraphEdge, GraphNode, GraphOut } from "../api/types";

export const NODE_W = 184;
export const NODE_H = 68;
export const H_GAP = 24;
export const ROW_H = 132;
/** Between two partners: room for the marriage ring the chart draws between them (ADR-0037). */
export const COUPLE_GAP = 48;

export interface LaidOutNode {
  node: GraphNode;
  x: number; // left
  y: number; // top
  children: string[]; // layout children (next generation away from root)
  hiddenDescendants: number; // count collapsed away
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
  /** The whole tree has no starting person: `rootId` is then only where keyboard focus starts. */
  noRootHighlight?: boolean;
  /** Complete-family layout only: recorded sibling / "other" links, drawn as a dotted arc. */
  links?: { a: string; b: string; kind: string }[];
  /** Complete-family layout only: one box per connected group (never joined to another). */
  groups?: { index: number; x: number; y: number; width: number; height: number; people: number }[];
  /** Rigid person/partner units in complete-family layouts, used by constrained arrangement. */
  blocks?: readonly (readonly string[])[];
}

function sexRank(n: GraphNode | undefined): number {
  const s = n?.person?.sex_at_birth;
  // presentation only: a stable order so parents don't swap sides between renders
  return s === "male" ? 0 : s === "female" ? 1 : n?.hidden ? 3 : 2;
}

export function layoutGraph(graph: GraphOut, collapsed: ReadonlySet<string> = new Set()): Layout {
  if (graph.direction === "family") return layoutFamilyTree(graph, collapsed);
  if (graph.direction === "complete") return layoutGenerations(graph, collapsed);
  const direction = graph.direction === "ancestors" ? "ancestors" : "descendants";
  const lineageGap = direction === "ancestors" ? COUPLE_GAP : H_GAP;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const rootId = String(graph.root_id);
  // adjacency away from the root
  const next = new Map<string, string[]>();
  for (const e of graph.edges) {
    const from = direction === "ancestors" ? e.target : e.source;
    const to = direction === "ancestors" ? e.source : e.target;
    if (!byId.has(from) || !byId.has(to)) continue;
    const list = next.get(from) ?? [];
    if (!list.includes(to)) list.push(to);
    next.set(from, list);
  }
  for (const [k, list] of next) next.set(k, [...list].sort((a, b) => sexRank(byId.get(a)) - sexRank(byId.get(b)) || (byId.get(a)?.person?.birth_year ?? 9999) - (byId.get(b)?.person?.birth_year ?? 9999)));

  // BFS spanning tree
  const layoutChildren = new Map<string, string[]>();
  const seen = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length) {
    const cur = queue.shift()!;
    const kids: string[] = [];
    for (const n of next.get(cur) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      kids.push(n);
      queue.push(n);
    }
    layoutChildren.set(cur, kids);
  }

  // In-law partners (node.partner) are not in the lineage; draw each beside the spouse it is
  // united with, as one couple unit whose children are centred beneath the pair.
  const partnersOf = new Map<string, string[]>();
  const attached = new Set<string>();
  for (const u of graph.unions ?? []) {
    const a = String(u.a);
    const b = String(u.b);
    const na = byId.get(a);
    const nb = byId.get(b);
    if (!na || !nb) continue;
    const [member, partner] = nb.partner && !na.partner ? [a, b] : na.partner && !nb.partner ? [b, a] : [null, null];
    if (!member || !partner || attached.has(partner) || !seen.has(member)) continue;
    attached.add(partner);
    partnersOf.set(member, [...(partnersOf.get(member) ?? []), partner]);
  }
  const unitW = (id: string) => {
    const k = partnersOf.get(id)?.length ?? 0;
    return NODE_W * (1 + k) + COUPLE_GAP * k;
  };

  const countBelow = (id: string): number => (layoutChildren.get(id) ?? []).reduce((s, c) => s + 1 + countBelow(c), 0);

  // subtree widths (collapsed nodes count as leaves)
  const width = new Map<string, number>();
  const measure = (id: string): number => {
    const kids = collapsed.has(id) ? [] : layoutChildren.get(id) ?? [];
    const own = unitW(id);
    const w = kids.length ? Math.max(own, kids.reduce((s, k) => s + measure(k), 0) + lineageGap * (kids.length - 1)) : own;
    width.set(id, w);
    return w;
  };
  measure(rootId);

  const out = new Map<string, LaidOutNode>();
  const rows = new Map<number, string[]>();
  const place = (id: string, left: number, depth: number) => {
    const w = width.get(id) ?? NODE_W;
    const isCollapsed = collapsed.has(id);
    const kids = isCollapsed ? [] : layoutChildren.get(id) ?? [];
    const node = byId.get(id)!;
    const unitX = left + (w - unitW(id)) / 2;
    const partners = partnersOf.get(id) ?? [];
    // presentation only: a daughter of the line stands to the right of her husband (ADR-0037)
    const husbandLeft = partners.length === 1 && node.person?.sex_at_birth === "female" && byId.get(partners[0])?.person?.sex_at_birth === "male";
    const x = husbandLeft ? unitX + NODE_W + COUPLE_GAP : unitX;
    out.set(id, {
      node,
      x,
      y: depth,
      children: layoutChildren.get(id) ?? [],
      collapsed: isCollapsed,
      hiddenDescendants: isCollapsed ? countBelow(id) : 0,
    });
    const gen = node.generation;
    rows.set(gen, [...(rows.get(gen) ?? []), id]);
    partners.forEach((pid, i) => {
      const px = husbandLeft ? unitX : unitX + (NODE_W + COUPLE_GAP) * (i + 1);
      out.set(pid, { node: byId.get(pid)!, x: px, y: depth, children: [], collapsed: false, hiddenDescendants: 0 });
      rows.set(gen, [...(rows.get(gen) ?? []), pid]);
    });
    let cursor = left;
    for (const k of kids) {
      place(k, cursor, depth + 1);
      cursor += (width.get(k) ?? NODE_W) + lineageGap;
    }
  };
  place(rootId, 0, 0);

  const maxDepth = Math.max(0, ...[...out.values()].map((n) => n.y));
  // ancestors grow upward: root at the bottom
  for (const n of out.values()) {
    const level = direction === "ancestors" ? maxDepth - n.y : n.y;
    n.y = level * ROW_H;
  }
  for (const [g, ids] of rows) rows.set(g, [...ids].sort((a, b) => out.get(a)!.x - out.get(b)!.x));

  const edges = graph.edges.filter((e) => out.has(e.source) && out.has(e.target));
  const couples = (graph.unions ?? [])
    .map((u) => ({ a: String(u.a), b: String(u.b), type: String(u.type ?? "spouse"), start_year: u.start_year ?? null }))
    .filter((c) => out.has(c.a) && out.has(c.b) && out.get(c.a)!.y === out.get(c.b)!.y);

  return {
    nodes: out,
    edges,
    couples,
    width: Math.max(width.get(rootId) ?? NODE_W, ...[...out.values()].map((n) => n.x + NODE_W)),
    height: (maxDepth + 1) * ROW_H - (ROW_H - NODE_H),
    rows,
    rootId,
  };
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

/** Away from the root: child → parents above the root's row, parent → children from it down. */
function outwardLinks(graph: GraphOut, collapsed: ReadonlySet<string>) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const outward = new Map<string, string[]>();
  for (const e of graph.edges) {
    const a = byId.get(e.source), b = byId.get(e.target);
    if (!a || !b) continue;
    const [from, to] = b.generation <= 0 ? [b.id, a.id] : [a.id, b.id];
    if (from !== to) outward.set(from, [...new Set([...(outward.get(from) ?? []), to])]);
  }
  const below = (start: string) => {
    const found = new Set<string>();
    const queue = [...(outward.get(start) ?? [])];
    for (const id of queue) {
      if (id === start || found.has(id)) continue;
      found.add(id);
      queue.push(...(outward.get(id) ?? []));
    }
    return found;
  };
  const hidden = new Set<string>();
  for (const id of collapsed) for (const child of below(id)) hidden.add(child);
  return { byId, outward, below, hidden };
}

/**
 * The User Family Tree (ADR-0037): the root's ancestors as a pedigree above them and their
 * spouse and descendants below. In every couple the husband stands on the left and the wife on
 * the right, so the husband's parents are always on the left and the wife's on the right; each
 * couple stands close enough for the marriage ring. Presentation only: nothing is inferred.
 */
function layoutFamilyTree(graph: GraphOut, collapsed: ReadonlySet<string>): Layout {
  const { byId, outward, below, hidden } = outwardLinks(graph, collapsed);
  const rootId = String(graph.root_id);
  if (!byId.has(rootId)) return layoutGenerations(graph, collapsed);
  const shown = (id: string) => byId.has(id) && !hidden.has(id);

  // --- the root and everyone below: the descendants layout, on the root's row and below
  const lower = new Set(graph.nodes.filter((n) => n.generation >= 0 && shown(n.id)).map((n) => n.id));
  const down = layoutGraph(
    {
      ...graph,
      direction: "descendants",
      nodes: graph.nodes.filter((n) => lower.has(n.id)),
      edges: graph.edges.filter((e) => lower.has(e.source) && lower.has(e.target) && byId.get(e.source)!.generation < byId.get(e.target)!.generation),
      unions: (graph.unions ?? []).filter((u) => lower.has(u.a) && lower.has(u.b)),
    },
    collapsed,
  );

  // --- the pedigree above the root: father's side on the left, mother's on the right
  const parentsOf = new Map<string, string[]>();
  for (const e of graph.edges) {
    const p = byId.get(e.source), c = byId.get(e.target);
    if (!p || !c || p.generation >= 0 || p.generation >= c.generation || c.generation > 0 || !shown(p.id)) continue;
    if (c.generation === 0 && c.id !== rootId) continue;
    const list = parentsOf.get(c.id) ?? [];
    if (!list.includes(p.id)) list.push(p.id);
    parentsOf.set(c.id, list);
  }
  for (const list of parentsOf.values()) list.sort((a, b) => sexRank(byId.get(a)) - sexRank(byId.get(b)) || (byId.get(a)?.person?.birth_year ?? 9999) - (byId.get(b)?.person?.birth_year ?? 9999) || a.localeCompare(b));
  // each ancestor is placed once, under the first child that reaches them (pedigree collapse)
  const pedigree = new Map<string, string[]>();
  const claimed = new Set<string>([rootId]);
  const claim = (id: string) => {
    const ups = collapsed.has(id) ? [] : (parentsOf.get(id) ?? []).filter((p) => !claimed.has(p));
    ups.forEach((p) => claimed.add(p));
    pedigree.set(id, ups);
    ups.forEach(claim);
  };
  claim(rootId);
  const span = new Map<string, number>();
  const measure = (id: string): number => {
    const ups = pedigree.get(id) ?? [];
    const w = Math.max(NODE_W, ups.reduce((s, p) => s + measure(p), 0) + COUPLE_GAP * Math.max(0, ups.length - 1));
    span.set(id, w);
    return w;
  };
  measure(rootId);
  const upX = new Map<string, number>();
  const placeUp = (id: string, left: number, anchor: "left" | "right" | "centre") => {
    const w = span.get(id)!;
    const ups = pedigree.get(id) ?? [];
    if (id !== rootId) upX.set(id, anchor === "left" ? left : anchor === "right" ? left + w - NODE_W : left + (w - NODE_W) / 2);
    const used = ups.reduce((s, p) => s + span.get(p)!, 0) + COUPLE_GAP * Math.max(0, ups.length - 1);
    let cursor = left + (w - used) / 2;
    ups.forEach((p, i) => {
      // a lone parent stands straight above; a couple meets in the middle, husband on the left
      placeUp(p, cursor, ups.length === 1 ? anchor : i === 0 ? "right" : "left");
      cursor += span.get(p)! + COUPLE_GAP;
    });
  };
  const rootUps = pedigree.get(rootId) ?? [];
  placeUp(rootId, 0, "centre");
  // the root stands below the middle of their parents (their ring, or a lone parent's card)
  const rootDown = down.nodes.get(rootId)?.x ?? 0;
  let rootAbove = (span.get(rootId)! - NODE_W) / 2;
  if (rootUps.length === 2) rootAbove = upX.get(rootUps[0])! + NODE_W + COUPLE_GAP / 2 - NODE_W / 2;
  else if (rootUps.length === 1) rootAbove = upX.get(rootUps[0])!;
  const shiftUp = rootDown - rootAbove;

  // --- together, then anyone not yet placed (another spouse of an ancestor) at the end of their row
  const minGen = Math.min(0, ...graph.nodes.filter((n) => shown(n.id)).map((n) => n.generation));
  const nodes = new Map<string, LaidOutNode>();
  const put = (id: string, x: number) => {
    const n = byId.get(id)!;
    nodes.set(id, {
      node: n, x, y: (n.generation - minGen) * ROW_H,
      children: outward.get(id) ?? [], collapsed: collapsed.has(id),
      hiddenDescendants: collapsed.has(id) ? below(id).size : 0,
    });
  };
  for (const [id, n] of down.nodes) put(id, n.x);
  for (const [id, x] of upX) put(id, x + shiftUp);
  const rowEnd = (y: number) => Math.max(-Infinity, ...[...nodes.values()].filter((n) => n.y === y).map((n) => n.x + NODE_W));
  for (const n of graph.nodes) {
    if (nodes.has(n.id) || !shown(n.id)) continue;
    const y = (n.generation - minGen) * ROW_H;
    const end = rowEnd(y);
    put(n.id, Number.isFinite(end) ? end + COUPLE_GAP : 0);
  }
  const minX = Math.min(...[...nodes.values()].map((n) => n.x));
  const rows = new Map<number, string[]>();
  for (const n of nodes.values()) {
    n.x -= minX;
    rows.set(n.node.generation, [...(rows.get(n.node.generation) ?? []), n.node.id]);
  }
  for (const [g, ids] of rows) rows.set(g, ids.sort((a, b) => nodes.get(a)!.x - nodes.get(b)!.x));
  const maxY = Math.max(0, ...[...nodes.values()].map((n) => n.y));
  return {
    nodes, rows, rootId,
    width: Math.max(NODE_W, ...[...nodes.values()].map((n) => n.x + NODE_W)),
    height: maxY + NODE_H,
    edges: graph.edges.filter((e) => nodes.has(e.source) && nodes.has(e.target)),
    couples: (graph.unions ?? []).filter((u) => nodes.has(u.a) && nodes.has(u.b)).map((u) => ({ a: u.a, b: u.b, type: u.type, start_year: u.start_year ?? null })),
  };
}

/** The complete scope (and any graph without its root) keeps every component and generation. */
function layoutGenerations(graph: GraphOut, collapsed: ReadonlySet<string>): Layout {
  const { byId, outward, below, hidden } = outwardLinks(graph, collapsed);
  const rows = new Map<number, string[]>();
  for (const n of graph.nodes) {
    if (!hidden.has(n.id)) rows.set(n.generation, [...(rows.get(n.generation) ?? []), n.id]);
  }
  for (const [g, ids] of rows) {
    ids.sort((a, b) => (byId.get(a)?.person?.birth_year ?? 9999) - (byId.get(b)?.person?.birth_year ?? 9999) || a.localeCompare(b));
    // Keep recorded couples adjacent without inventing a relationship or dropping other nodes.
    for (const u of graph.unions ?? []) {
      const ai = ids.indexOf(u.a), bi = ids.indexOf(u.b);
      if (ai >= 0 && bi >= 0 && Math.abs(ai - bi) > 1) {
        ids.splice(bi, 1);
        ids.splice(ids.indexOf(u.a) + 1, 0, u.b);
      }
    }
    rows.set(g, ids);
  }
  const min = Math.min(0, ...rows.keys());
  const max = Math.max(0, ...rows.keys());
  const width = Math.max(NODE_W, ...[...rows.values()].map((ids) => ids.length * (NODE_W + H_GAP) - H_GAP));
  const nodes = new Map<string, LaidOutNode>();
  for (const [g, ids] of rows) {
    const start = (width - (ids.length * (NODE_W + H_GAP) - H_GAP)) / 2;
    ids.forEach((id, i) => nodes.set(id, {
      node: byId.get(id)!, x: start + i * (NODE_W + H_GAP), y: (g - min) * ROW_H,
      children: outward.get(id) ?? [], collapsed: collapsed.has(id),
      hiddenDescendants: collapsed.has(id) ? below(id).size : 0,
    }));
  }
  return {
    nodes, rows, width, height: (max - min) * ROW_H + NODE_H, rootId: String(graph.root_id),
    edges: graph.edges.filter((e) => nodes.has(e.source) && nodes.has(e.target)),
    couples: (graph.unions ?? []).filter((u) => nodes.has(u.a) && nodes.has(u.b)).map((u) => ({ a: u.a, b: u.b, type: u.type, start_year: u.start_year ?? null })),
  };
}
