/**
 * Layout for the complete family graph (ADR-0034): several families joined by marriages, ancestors
 * and descendants of the same person, and disconnected groups side by side.
 *
 * The server decides who is in the graph and on which row (`generation`); nothing is fetched,
 * inferred or joined here. Each connected group is arranged on its own by the shared engine
 * (`familyEngine.ts`, ADR-0048) and the groups are packed onto shelves. No line is ever drawn
 * between two groups.
 */
import type { FamilyGraphEdge, FamilyGraphLink, FamilyGraphNode } from "../api/types";
import { arrange } from "./familyEngine";
import { spaceRows } from "./familyRoutes";
import { H_GAP, NODE_H, NODE_W, ROW_H, coParents, engineEdges, enginePerson, fold, foldHolders, type LaidOutNode, type Layout } from "./treeLayout";

const STEP = NODE_W + H_GAP;
const GROUP_GAP_X = 96;
const GROUP_GAP_Y = 112;
/** Kept free beside a group only when a recorded link joins two different rows. */
const ROUTE_SPACE = 72;

export interface FamilyGraphData {
  nodes: readonly FamilyGraphNode[];
  edges: readonly FamilyGraphEdge[];
  links: readonly FamilyGraphLink[];
  rootId?: string | null;
}

/** Try a few deterministic shelf widths; best-fit shelves can put small groups beside a tall one. */
function packGroups(rects: { g: number; width: number; height: number }[]) {
  const widest = Math.max(STEP * 5, ...rects.map((r) => r.width));
  const area = rects.reduce((sum, r) => sum + (r.width + GROUP_GAP_X) * (r.height + GROUP_GAP_Y), 0);
  const narrowest = Math.min(...rects.map((r) => r.width));
  const candidates = [...new Set([widest, widest + (Number.isFinite(narrowest) ? narrowest + GROUP_GAP_X : 0), Math.max(widest, Math.sqrt(area * 1.6)), Math.max(widest, Math.sqrt(area * 2.4))])];
  const order = [...rects].sort((a, b) => b.height - a.height || b.width - a.width || a.g - b.g);
  const plans = candidates.map((limit) => {
    const shelves: { used: number; height: number; items: { g: number; x: number }[] }[] = [];
    for (const r of order) {
      const shelf = shelves.filter((s) => s.used + r.width <= limit).sort((a, b) => (limit - a.used - r.width) - (limit - b.used - r.width))[0];
      if (shelf) {
        shelf.items.push({ g: r.g, x: shelf.used });
        shelf.used += r.width + GROUP_GAP_X;
        shelf.height = Math.max(shelf.height, r.height);
      } else shelves.push({ used: r.width + GROUP_GAP_X, height: r.height, items: [{ g: r.g, x: 0 }] });
    }
    const positions = new Map<number, { x: number; y: number }>();
    let y = 0, width = 0;
    for (const shelf of shelves) {
      for (const item of shelf.items) positions.set(item.g, { x: item.x, y });
      width = Math.max(width, shelf.used - GROUP_GAP_X);
      y += shelf.height + GROUP_GAP_Y;
    }
    const height = Math.max(0, y - GROUP_GAP_Y);
    return { positions, width, height, score: width * height + 0.1 * Math.abs(width - 1.6 * height) * (width + height) };
  });
  return plans.sort((a, b) => a.score - b.score || a.width - b.width)[0];
}

export function layoutFamily(given: FamilyGraphData, collapsed: ReadonlySet<string> = new Set()): Layout {
  const outward = new Map<string, string[]>();
  for (const e of given.edges) if (e.source !== e.target) outward.set(e.source, [...new Set([...(outward.get(e.source) ?? []), e.target])]);
  const rowOf = new Map(given.nodes.map((n) => [n.id, n.generation]));
  const allTies = coParents(given.edges, given.links.filter((l) => l.kind === "union"), (id) => rowOf.get(id));
  const { shown, counts } = fold(given.nodes.map((n) => n.id), given.edges, [...given.links, ...allTies], outward, collapsed, null);
  const data = collapsed.size ? { ...given, nodes: given.nodes.filter((n) => shown.has(n.id)) } : given;
  const ties = allTies.filter((l) => shown.has(l.a) && shown.has(l.b));
  // appended in place: a copy per person would make a large family quadratic
  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  const groups = new Map<number, FamilyGraphNode[]>();
  for (const n of data.nodes) push(groups, n.component, n);
  const groupOf = new Map(data.nodes.map((n) => [n.id, n.component]));
  const edgesBy = new Map<number, FamilyGraphEdge[]>();
  for (const e of data.edges) {
    const g = groupOf.get(e.source);
    if (g === undefined || g !== groupOf.get(e.target)) continue; // never across groups
    push(edgesBy, g, e);
  }
  const linksBy = new Map<number, FamilyGraphLink[]>();
  for (const l of data.links) {
    const g = groupOf.get(l.a);
    if (g === undefined || g !== groupOf.get(l.b)) continue;
    push(linksBy, g, l);
  }

  const out = new Map<string, LaidOutNode>();
  const boxes: NonNullable<Layout["groups"]> = [];
  const order = [...groups.keys()].sort((a, b) => a - b);
  const genOf = new Map(data.nodes.map((n) => [n.id, n.generation]));
  const laid = order.map((g) => {
    const nodes = groups.get(g)!, edges = edgesBy.get(g) ?? [], links = linksBy.get(g) ?? [];
    const own = new Set(nodes.map((n) => n.id));
    const r = arrange(nodes.map((n) => enginePerson(n)), engineEdges(edges), [...links.filter((l) => l.kind === "union"), ...ties].filter((l) => own.has(l.a)).map((l) => [l.a, l.b] as const));
    const gens = nodes.map((n) => n.generation);
    const top = Math.min(...gens);
    // Padding belongs to the packed rectangle, so routes cannot run through a neighbouring group.
    const channel = links.some((l) => genOf.get(l.a) !== genOf.get(l.b)) || edges.some((e) => genOf.get(e.target)! <= genOf.get(e.source)!);
    return { g, r, top, content: r.width, channel, width: r.width + (channel ? ROUTE_SPACE : 0), height: (Math.max(...gens) - top) * ROW_H + NODE_H };
  });
  const packed = packGroups(laid);
  const corridors = new Map<string, Map<number, number>>();
  const at = new Map<string, number>();
  for (const l of laid) {
    const { x, y } = packed.positions.get(l.g)!;
    for (const n of groups.get(l.g)!) {
      at.set(n.id, x + l.r.x.get(n.id)!);
      out.set(n.id, { node: n, x: at.get(n.id)!, y: y + (n.generation - l.top) * ROW_H, children: [], hiddenDescendants: counts.get(n.id) ?? 0, collapsed: collapsed.has(n.id) });
    }
    for (const [key, own] of l.r.corridors) corridors.set(key, new Map([...own].map(([g, cx]) => [y + (g - l.top) * ROW_H, x + cx])));
    boxes.push({ index: l.g, x, y, width: l.width, channel: l.channel ? x + l.content : undefined, height: l.height, people: groups.get(l.g)!.filter((n) => n.person).length });
  }

  const hasParents = new Set(data.edges.map((e) => e.target));
  const { children, foldWith } = foldHolders(outward, [...data.links.filter((l) => l.kind === "union"), ...ties].map((l) => [l.a, l.b] as const), (id) => hasParents.has(id), at);
  for (const n of out.values()) {
    n.children = (children.get(n.node.id) ?? []).filter((c) => genOf.has(c) || n.collapsed);
    n.foldWith = foldWith.get(n.node.id);
  }

  const rows = new Map<number, string[]>();
  for (const n of out.values()) push(rows, n.y, n.node.id);
  for (const [k, ids] of rows) rows.set(k, ids.sort((a, b) => out.get(a)!.x - out.get(b)!.x));

  const has = (id: string) => out.has(id);
  const rootId = data.rootId && out.has(data.rootId) ? data.rootId : (data.nodes[0]?.id ?? "");
  return spaceRows({
    nodes: out,
    corridors,
    ties,
    edges: data.edges.filter((e) => has(e.source) && has(e.target) && groupOf.get(e.source) === groupOf.get(e.target)),
    couples: data.links
      .filter((l) => l.kind === "union" && has(l.a) && has(l.b) && groupOf.get(l.a) === groupOf.get(l.b))
      .map((l) => ({ a: l.a, b: l.b, type: l.type, start_year: l.start_year ?? null })),
    links: data.links
      .filter((l) => l.kind !== "union" && has(l.a) && has(l.b) && groupOf.get(l.a) === groupOf.get(l.b))
      .map((l) => ({ a: l.a, b: l.b, kind: l.kind })),
    groups: boxes,
    blocks: laid.flatMap((l) => l.r.blocks),
    width: Math.max(NODE_W, packed.width),
    height: packed.height,
    rows,
    rootId,
    noRootHighlight: !(data.rootId && out.has(data.rootId)),
  });
}
