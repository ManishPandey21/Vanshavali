/**
 * Layout for the complete family graph (ADR-0034): several families joined by marriages, ancestors
 * and descendants of the same person, and disconnected groups side by side.
 *
 * The server decides who is in the graph and on which row (`generation`); nothing is fetched,
 * inferred or joined here. This file only chooses horizontal positions:
 *
 * 1. People are grouped into *blocks*: a person with their partners on the same row. A block is
 *    rigid with room for marriage rings; path-shaped union networks keep every pair adjacent. Branching networks use secondary routes.
 * 2. Blocks are ordered by a walk down from each founder (block, then each child's block), so
 *    siblings stay together under their parents.
 * 3. Crossing-reduction sweeps improve block order, then relaxation centres blocks without overlap.
 * 4. Each connected group is laid out on its own and the groups are packed onto shelves. No line is
 *    ever drawn between two groups.
 */
import type { FamilyGraphEdge, FamilyGraphLink, FamilyGraphNode } from "../api/types";
import { COUPLE_GAP, H_GAP, NODE_H, NODE_W, ROW_H, type LaidOutNode, type Layout } from "./treeLayout";

const STEP = NODE_W + H_GAP;
/** From one partner's card to the next inside a couple. */
const PARTNER_STEP = NODE_W + COUPLE_GAP;
const GROUP_GAP_X = 96;
const GROUP_GAP_Y = 112;
const SWEEPS = 6;
const ROUTE_SPACE = 72;

export interface FamilyGraphData {
  nodes: readonly FamilyGraphNode[];
  edges: readonly FamilyGraphEdge[];
  links: readonly FamilyGraphLink[];
  rootId?: string | null;
}

interface Block {
  ids: string[];
  gen: number;
  x: number;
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

function byAgeThenId(a: FamilyGraphNode, b: FamilyGraphNode) {
  return (a.person?.birth_year ?? 9999) - (b.person?.birth_year ?? 9999) || a.id.localeCompare(b.id);
}

function layoutGroup(
  nodes: FamilyGraphNode[],
  edges: readonly FamilyGraphEdge[],
  links: readonly FamilyGraphLink[],
): { pos: Map<string, { x: number; y: number }>; width: number; height: number; blocks: string[][] } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const add = (m: Map<string, string[]>, k: string, v: string) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  const children = new Map<string, string[]>();
  const parents = new Map<string, string[]>();
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    add(children, e.source, e.target);
    add(parents, e.target, e.source);
  }
  for (const m of [children, parents]) for (const [id, ids] of m) m.set(id, [...new Set(ids)].sort());
  const partners = new Map<string, string[]>();
  for (const l of links) {
    if (!byId.has(l.a) || !byId.has(l.b) || l.kind !== "union") continue;
    add(partners, l.a, l.b);
    add(partners, l.b, l.a);
  }
  const gen = (id: string) => byId.get(id)!.generation;
  const sorted = (ids: readonly string[]) => [...new Set(ids)].sort((a, b) => byAgeThenId(byId.get(a)!, byId.get(b)!));

  // 1 + 2: blocks, in walk order per row
  const rows = new Map<number, Block[]>();
  const blockOf = new Map<string, Block>();
  const startBlock = (first: string): Block => {
    const ids = [first];
    const block: Block = { ids, gen: gen(first), x: 0 };
    blockOf.set(first, block);
    for (let i = 0; i < ids.length; i++) {
      for (const p of sorted(partners.get(ids[i]) ?? [])) {
        if (blockOf.has(p) || gen(p) !== block.gen) continue;
        blockOf.set(p, block);
        ids.push(p);
      }
    }
    // A union path has an exact adjacency solution. BFS order does not find it when
    // discovery starts in the middle (including an ordinary second marriage).
    const members = new Set(ids);
    const adjacent = (id: string) => sorted(partners.get(id) ?? []).filter((p) => members.has(p));
    const ends = sorted(ids.filter((id) => adjacent(id).length === 1));
    if (ends.length === 2 && ids.every((id) => adjacent(id).length <= 2)) {
      const path: string[] = [];
      let current: string | undefined = ends[0];
      let previous: string | undefined;
      while (current) {
        path.push(current);
        const next: string | undefined = adjacent(current).find((id) => id !== previous);
        previous = current;
        current = next;
      }
      block.ids = path;
    }
    if (block.ids.length === 2 && byId.get(block.ids[0])!.person?.sex_at_birth === "female" && byId.get(block.ids[1])!.person?.sex_at_birth === "male") block.ids.reverse();
    const row = rows.get(block.gen);
    if (row) row.push(block);
    else rows.set(block.gen, [block]);
    return block;
  };
  /** Married into another family in this graph: their spouse's parents are here too. */
  const marriedOut = (id: string) =>
    (partners.get(id) ?? []).some((p) => gen(p) === gen(id) && (parents.get(p) ?? []).some((pp) => !(parents.get(id) ?? []).includes(pp)));
  const siblingOrder = (ids: readonly string[]) => {
    const all = sorted(ids);
    return [...all.filter((id) => !marriedOut(id)), ...all.filter(marriedOut)];
  };
  const walk = (start: string) => {
    // explicit stack: a family can be many generations deep and very wide
    const stack = [start];
    while (stack.length) {
      const id = stack.pop()!;
      if (blockOf.has(id)) continue;
      const block = startBlock(id);
      const next: string[] = [];
      const kids: string[] = [];
      for (const m of block.ids) kids.push(...(children.get(m) ?? []));
      next.push(...siblingOrder(kids));
      for (let i = next.length - 1; i >= 0; i--) if (!blockOf.has(next[i])) stack.push(next[i]);
    }
  };
  const size = new Map<string, number>();
  const founders = nodes.filter((n) => !(parents.get(n.id) ?? []).length);
  const descendants = (id: string): number => {
    // cheap proxy for "main line first": direct children + grandchildren
    if (size.has(id)) return size.get(id)!;
    const kids = children.get(id) ?? [];
    const v = kids.length + kids.reduce((s, k) => s + (children.get(k) ?? []).length, 0);
    size.set(id, v);
    return v;
  };
  founders.sort((a, b) => a.generation - b.generation || descendants(b.id) - descendants(a.id) || byAgeThenId(a, b));
  for (const f of founders) walk(f.id);
  for (const n of [...nodes].sort((a, b) => a.generation - b.generation || byAgeThenId(a, b))) walk(n.id); // cycles

  // 3: horizontal positions
  const gens = [...rows.keys()].sort((a, b) => a - b);
  // Score endpoint-order inversions, grouped by the two ranks an edge spans. Parallel
  // typed facts count once. A Fenwick tree avoids quadratic work on wide generations.
  const geometricEdges = [...children].flatMap(([source, ids]) => ids.map((target) => ({ source, target })));
  const ranks = () => {
    const at = new Map<string, number>();
    for (const row of rows.values()) {
      let i = 0;
      for (const b of row) for (const id of b.ids) at.set(id, i++);
    }
    return at;
  };
  const crossings = () => {
    const at = ranks();
    const pairs = new Map<string, typeof geometricEdges>();
    for (const e of geometricEdges) {
      const key = `${gen(e.source)}:${gen(e.target)}`;
      const list = pairs.get(key);
      if (list) list.push(e);
      else pairs.set(key, [e]);
    }
    let count = 0;
    for (const es of pairs.values()) {
      es.sort((a, b) => at.get(a.source)! - at.get(b.source)! || at.get(a.target)! - at.get(b.target)!);
      const targets = [...new Set(es.map((e) => at.get(e.target)!))].sort((a, b) => a - b);
      const index = new Map(targets.map((v, i) => [v, i + 1]));
      const bit = new Int32Array(targets.length + 1);
      let seen = 0;
      for (const e of es) {
        const i = index.get(at.get(e.target)!)!;
        let before = 0;
        for (let j = i; j > 0; j -= j & -j) before += bit[j];
        count += seen++ - before;
        for (let j = i; j < bit.length; j += j & -j) bit[j]++;
      }
    }
    return count;
  };
  let score = crossings();
  for (let s = 0; s < 4 && score > 0; s++) {
    for (const [sequence, towards] of [[gens, parents], [[...gens].reverse(), children]] as const) {
      for (const g of sequence) {
        const row = rows.get(g)!;
        if (row.length < 2) continue;
        const at = ranks();
        const wanted = new Map(row.map((b, i) => {
          const peers = b.ids.flatMap((id) => (towards.get(id) ?? []).map((p) => at.get(p)!)).sort((a, b) => a - b);
          return [b, peers.length ? (peers[(peers.length - 1) >> 1] + peers[peers.length >> 1]) / 2 : i];
        }));
        const previous = new Map(row.map((b, i) => [b, i]));
        const candidate = [...row].sort((a, b) => wanted.get(a)! - wanted.get(b)! || previous.get(a)! - previous.get(b)!);
        rows.set(g, candidate);
        const next = crossings();
        if (next < score) score = next;
        else rows.set(g, row);
      }
    }
  }
  const width = (b: Block) => b.ids.length * PARTNER_STEP - COUPLE_GAP;
  for (const g of gens) {
    let x = 0;
    for (const b of rows.get(g)!) {
      b.x = x;
      x += width(b) + H_GAP;
    }
  }
  const centre = (id: string) => {
    const b = blockOf.get(id)!;
    return b.x + b.ids.indexOf(id) * PARTNER_STEP + NODE_W / 2;
  };
  const settle = (row: Block[], wanted: (number | null)[]) => {
    // keep the order, never overlap: average of a left-packed and a right-packed pass
    const want = wanted.map((w, i) => w ?? row[i].x);
    const left: number[] = [];
    for (let i = 0; i < row.length; i++) left[i] = i ? Math.max(want[i], left[i - 1] + width(row[i - 1]) + H_GAP) : want[i];
    const right: number[] = [];
    for (let i = row.length - 1; i >= 0; i--)
      right[i] = i < row.length - 1 ? Math.min(want[i], right[i + 1] - width(row[i]) - H_GAP) : want[i];
    for (let i = 0; i < row.length; i++) row[i].x = (left[i] + right[i]) / 2;
    for (let i = 1; i < row.length; i++) row[i].x = Math.max(row[i].x, row[i - 1].x + width(row[i - 1]) + H_GAP);
  };
  const pull = (b: Block, towards: Map<string, string[]>): number | null => {
    let sum = 0;
    let n = 0;
    b.ids.forEach((id, i) => {
      for (const other of towards.get(id) ?? []) {
        if (!blockOf.has(other)) continue;
        sum += centre(other) - i * PARTNER_STEP - NODE_W / 2;
        n += 1;
      }
    });
    return n ? sum / n : null;
  };
  for (let s = 0; s < SWEEPS; s++) {
    for (const g of [...gens].reverse()) settle(rows.get(g)!, rows.get(g)!.map((b) => pull(b, children)));
    for (const g of gens) settle(rows.get(g)!, rows.get(g)!.map((b) => pull(b, parents)));
  }

  let minX = Infinity;
  let maxX = -Infinity;
  for (const g of gens)
    for (const b of rows.get(g)!) {
      minX = Math.min(minX, b.x);
      maxX = Math.max(maxX, b.x + width(b));
    }
  const pos = new Map<string, { x: number; y: number }>();
  const top = gens[0] ?? 0;
  for (const g of gens)
    for (const b of rows.get(g)!) b.ids.forEach((id, i) => pos.set(id, { x: b.x - minX + i * PARTNER_STEP, y: (g - top) * ROW_H }));
  return { pos, width: Math.max(NODE_W, maxX - minX), height: (gens.length ? gens[gens.length - 1] - top : 0) * ROW_H + NODE_H, blocks: gens.flatMap((g) => rows.get(g)!.map((b) => b.ids)) };
}

export function layoutFamily(data: FamilyGraphData): Layout {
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
  const laid = order.map((g) => ({ g, ...layoutGroup(groups.get(g)!, edgesBy.get(g) ?? [], linksBy.get(g) ?? []) }));
  // Reserve a channel beside each component for long/cross-row links. Padding belongs
  // to the packed rectangle, so routes cannot run through a neighbouring component.
  const packed = packGroups(laid.map((l) => ({ ...l, width: l.width + ROUTE_SPACE })));
  for (const l of laid) {
    const { x, y } = packed.positions.get(l.g)!;
    for (const n of groups.get(l.g)!) {
      const p = l.pos.get(n.id)!;
      out.set(n.id, { node: n, x: x + p.x, y: y + p.y, children: [], hiddenDescendants: 0, collapsed: false });
    }
    boxes.push({ index: l.g, x, y, width: l.width + ROUTE_SPACE, height: l.height, people: groups.get(l.g)!.filter((n) => n.person).length });
  }

  const rows = new Map<number, string[]>();
  for (const n of out.values()) push(rows, n.y, n.node.id);
  for (const [k, ids] of rows) rows.set(k, ids.sort((a, b) => out.get(a)!.x - out.get(b)!.x));

  const has = (id: string) => out.has(id);
  const rootId = data.rootId && out.has(data.rootId) ? data.rootId : (data.nodes[0]?.id ?? "");
  return {
    nodes: out,
    edges: data.edges.filter((e) => has(e.source) && has(e.target) && groupOf.get(e.source) === groupOf.get(e.target)),
    couples: data.links
      .filter((l) => l.kind === "union" && has(l.a) && has(l.b) && groupOf.get(l.a) === groupOf.get(l.b))
      .map((l) => ({ a: l.a, b: l.b, type: l.type, start_year: l.start_year ?? null })),
    links: data.links
      .filter((l) => l.kind !== "union" && has(l.a) && has(l.b) && groupOf.get(l.a) === groupOf.get(l.b))
      .map((l) => ({ a: l.a, b: l.b, kind: l.kind })),
    groups: boxes,
    blocks: laid.flatMap((l) => l.blocks),
    width: Math.max(NODE_W, packed.width),
    height: packed.height,
    rows,
    rootId,
    noRootHighlight: !(data.rootId && out.has(data.rootId)),
  };
}
