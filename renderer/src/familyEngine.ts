/**
 * The one layout engine behind every family chart (ADR-0048).
 *
 * People are drawn in rows, one per generation. The engine decides only where on its row each card
 * stands; it never adds, drops or repeats a person and never infers a relationship.
 *
 * 1. *Blocks.* A person and their partners stand together. The recorded parents of one child count
 *    as partners here even when no marriage is recorded, so their children can share one line.
 * 2. *Families.* A child hangs from its parents' shared point, not from each parent. A line that
 *    skips a generation gets a narrow corridor of its own in every row it passes, so it never runs
 *    behind a card.
 * 3. *Order.* Blocks start in family order (eldest first), then are reordered only where that
 *    removes crossings or shortens the bars between parents and children.
 * 4. *Position.* Each row is placed by least squares: parents over the middle of their children,
 *    children under their parents, cards never closer than the gap.
 */
export const CARD_W = 184;
export const SIBLING_GAP = 24;
export const PARTNER_GAP = 48;
const PARTNER_STEP = CARD_W + PARTNER_GAP;
const CORRIDOR_W = 8;

export interface EnginePerson {
  id: string;
  gen: number;
  sex?: string | null;
  year?: number | null;
}
/** `kind`: parent facts of different kinds (adoptive beside biological) are never merged into one line. */
export interface EngineEdge {
  source: string;
  target: string;
  kind: string;
}
export interface EngineResult {
  x: Map<string, number>;
  blocks: string[][];
  width: number;
  /** For each family whose line skips a generation: the x of its corridor on each row it passes. */
  corridors: Map<string, Map<number, number>>;
}

export const familyKey = (parents: readonly string[]) => [...parents].sort().join("+");

/**
 * The parents a child hangs from, in groups of one or two: partners first, then any two remaining
 * parents whose facts are of the same kind (a birth mother and an adoptive father who are not
 * recorded as partners stay apart). Shared with the drawing code so that both agree.
 */
export function parentGroups<T extends { source: string; kind: string }>(facts: readonly T[], partners: (a: string, b: string) => boolean): T[][] {
  const left = [...facts];
  const out: T[][] = [];
  const takePair = (ok: (a: T, b: T) => boolean) => {
    for (let i = 0; i < left.length; i++) {
      const j = left.findIndex((b, k) => k > i && b.source !== left[i].source && ok(left[i], b));
      if (j < 0) continue;
      const [b] = left.splice(j, 1);
      const [a] = left.splice(i, 1);
      out.push([a, b]);
      i--;
    }
  };
  takePair((a, b) => a.kind === b.kind && partners(a.source, b.source));
  takePair((a, b) => partners(a.source, b.source));
  takePair((a, b) => a.kind === b.kind);
  return [...out, ...left.map((e) => [e])];
}

interface Item {
  ids: string[]; // empty for a corridor
  family?: string;
  gen: number;
  width: number;
  x: number;
  at: number; // index in its row
  up: Port[];
  down: Port[];
}
interface Port {
  link: Link;
  dx: number;
}
/** One family in one gap between rows: from its anchor above to children (or its corridor) below. */
interface Link {
  from: Item;
  fromDx: number;
  to: { item: Item; dx: number }[];
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}

/** Partners on one row, ordered so that as many pairs as possible stand side by side. */
function orderBlock(ids: string[], partners: Map<string, Set<string>>, byAge: (a: string, b: string) => number, sex: (id: string) => string | null | undefined): string[] {
  if (ids.length < 2) return ids;
  const inside = new Set(ids);
  const near = (id: string) => [...(partners.get(id) ?? [])].filter((p) => inside.has(p)).sort(byAge);
  if (ids.length === 2) {
    const [a, b] = [...ids].sort(byAge);
    // the husband stands on the left (ADR-0037)
    return sex(a) === "female" && sex(b) === "male" ? [b, a] : sex(b) === "female" && sex(a) !== "female" ? [a, b] : sex(b) === "male" && sex(a) !== "male" ? [b, a] : [a, b];
  }
  const ends = ids.filter((id) => near(id).length === 1).sort(byAge);
  const out: string[] = [];
  const seen = new Set<string>();
  // walk from an end of the network, always leaving the longest way onward for last
  const depth = (id: string, from: Set<string>): number => 1 + Math.max(0, ...near(id).filter((p) => !from.has(p)).map((p) => depth(p, new Set([...from, id]))));
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
    const next = near(id).filter((p) => !seen.has(p));
    if (next.length > 1 && ids.length < 12) next.sort((a, b) => depth(b, new Set([...seen])) - depth(a, new Set([...seen])));
    // a further partner of the same person stands as close as possible: before the long branch
    next.forEach(visit);
  };
  visit(ends[0] ?? [...ids].sort(byAge)[0]);
  ids.forEach(visit);
  return out;
}

/** `outerSiblingsTo`: down to this row, brothers and sisters stand on their own side of a couple (ADR-0040) rather than strictly by age. */
export function arrange(people: readonly EnginePerson[], edges: readonly EngineEdge[], unions: readonly (readonly [string, string])[], outerSiblingsTo = -Infinity): EngineResult {
  const byId = new Map(people.map((p) => [p.id, p]));
  const gen = (id: string) => byId.get(id)!.gen;
  const byAge = (a: string, b: string) => (byId.get(a)!.year ?? 9999) - (byId.get(b)!.year ?? 9999) || (a < b ? -1 : a > b ? 1 : 0);

  // --- who hangs from whom
  const married = new Map<string, Set<string>>();
  const join = (m: Map<string, Set<string>>, a: string, b: string) => {
    if (!m.has(a)) m.set(a, new Set());
    if (!m.has(b)) m.set(b, new Set());
    m.get(a)!.add(b);
    m.get(b)!.add(a);
  };
  for (const [a, b] of unions) if (a !== b && byId.has(a) && byId.has(b) && gen(a) === gen(b)) join(married, a, b);
  const facts = new Map<string, EngineEdge[]>();
  for (const e of edges) if (byId.has(e.source) && byId.has(e.target) && gen(e.source) < gen(e.target)) push(facts, e.target, e);
  const partners = new Map([...married].map(([k, v]) => [k, new Set(v)]));
  const families = new Map<string, { parents: string[]; children: string[] }>();
  const childFamilies = new Map<string, string[]>();
  for (const p of people) {
    const mine = facts.get(p.id);
    if (!mine) continue;
    const rows = new Map<number, EngineEdge[]>();
    for (const e of mine) push(rows, gen(e.source), e);
    for (const row of rows.values()) {
      for (const group of parentGroups(row, (a, b) => !!married.get(a)?.has(b))) {
        const parents = group.map((e) => e.source);
        // the same parent recorded in two ways is still one parent
        if (parents.length === 1 && (childFamilies.get(p.id) ?? []).some((k) => families.get(k)!.parents.includes(parents[0]))) continue;
        if (parents.length === 2) join(partners, parents[0], parents[1]);
        const key = familyKey(parents);
        const f = families.get(key) ?? { parents, children: [] };
        if (!f.children.includes(p.id)) f.children.push(p.id);
        families.set(key, f);
        if (!(childFamilies.get(p.id) ?? []).includes(key)) push(childFamilies, p.id, key);
      }
    }
  }
  const familiesOf = new Map<string, string[]>();
  for (const [key, f] of families) {
    f.children.sort(byAge);
    for (const p of f.parents) push(familiesOf, p, key);
  }

  // --- blocks, in family order: down from each founder, eldest child first
  const rows = new Map<number, Item[]>();
  const itemOf = new Map<string, Item>();
  const addItem = (item: Item) => {
    const row = rows.get(item.gen) ?? [];
    item.at = row.length;
    row.push(item);
    rows.set(item.gen, row);
  };
  const blockFor = (first: string): Item => {
    const ids = [first];
    const seen = new Set(ids);
    for (const id of ids) for (const p of [...(partners.get(id) ?? [])].sort(byAge)) if (!seen.has(p)) {
      seen.add(p);
      ids.push(p);
    }
    const ordered = orderBlock(ids, partners, byAge, (id) => byId.get(id)!.sex);
    const item: Item = { ids: ordered, gen: gen(first), width: ordered.length * PARTNER_STEP - PARTNER_GAP, x: 0, at: 0, up: [], down: [] };
    for (const id of ordered) itemOf.set(id, item);
    addItem(item);
    return item;
  };
  /** Married into another family of this chart: comes last among the siblings, towards the in-laws. */
  const marriedOut = (id: string) => {
    const mine = childFamilies.get(id) ?? [];
    return [...(partners.get(id) ?? [])].some((p) => (childFamilies.get(p) ?? []).some((f) => !mine.includes(f)));
  };
  const corridorOf = new Map<string, Item>();
  const walk = (start: string) => {
    const stack = [start];
    while (stack.length) {
      const id = stack.pop()!;
      if (itemOf.has(id)) continue;
      const block = blockFor(id);
      const next: string[] = [];
      for (const m of block.ids) {
        for (const key of familiesOf.get(m) ?? []) {
          const f = families.get(key)!;
          for (const c of [...f.children.filter((k) => !marriedOut(k)), ...f.children.filter(marriedOut)]) if (!next.includes(c)) next.push(c);
          const last = Math.max(...f.children.map(gen));
          for (let g = block.gen + 1; g < last; g++) {
            const name = `${key}@${g}`;
            if (corridorOf.has(name)) continue;
            const item: Item = { ids: [], family: key, gen: g, width: CORRIDOR_W, x: 0, at: 0, up: [], down: [] };
            corridorOf.set(name, item);
            addItem(item);
          }
        }
      }
      for (let i = next.length - 1; i >= 0; i--) if (!itemOf.has(next[i])) stack.push(next[i]);
    }
  };
  const weight = (id: string) => (familiesOf.get(id) ?? []).reduce((s, k) => s + families.get(k)!.children.reduce((n, c) => n + 1 + (familiesOf.get(c)?.length ?? 0), 0), 0);
  const heavy = new Map(people.map((p) => [p.id, weight(p.id)]));
  const founders = people.filter((p) => !facts.has(p.id)).sort((a, b) => a.gen - b.gen || heavy.get(b.id)! - heavy.get(a.id)! || byAge(a.id, b.id));
  for (const f of founders) walk(f.id);
  for (const p of [...people].sort((a, b) => a.gen - b.gen || byAge(a.id, b.id))) walk(p.id);

  // --- links between neighbouring rows
  const links: Link[] = [];
  const centreIn = (item: Item, id: string) => item.ids.indexOf(id) * PARTNER_STEP + CARD_W / 2;
  const anchorIn = (item: Item, parents: string[]) => {
    const at = parents.map((p) => item.ids.indexOf(p)).sort((a, b) => a - b);
    if (at.length === 1) return at[0] * PARTNER_STEP + CARD_W / 2;
    if (at[1] - at[0] === 1) return at[0] * PARTNER_STEP + CARD_W + PARTNER_GAP / 2;
    // partners who cannot stand together: the line leaves the one with fewer partners
    const [a, b] = at.map((i) => partners.get(item.ids[i])!.size);
    return (a < b ? at[0] : at[1]) * PARTNER_STEP + CARD_W / 2;
  };
  for (const [key, f] of families) {
    const block = itemOf.get(f.parents[0])!;
    let from = block;
    let fromDx = anchorIn(block, f.parents);
    const last = Math.max(...f.children.map(gen));
    for (let g = block.gen + 1; g <= last; g++) {
      const to = f.children.filter((c) => gen(c) === g).map((c) => ({ item: itemOf.get(c)!, dx: centreIn(itemOf.get(c)!, c) }));
      const corridor = g < last ? corridorOf.get(`${key}@${g}`)! : null;
      if (corridor) to.push({ item: corridor, dx: CORRIDOR_W / 2 });
      const link: Link = { from, fromDx, to };
      links.push(link);
      from.down.push({ link, dx: fromDx });
      for (const t of to) t.item.up.push({ link, dx: t.dx });
      if (corridor) {
        from = corridor;
        fromDx = CORRIDOR_W / 2;
      }
    }
  }

  const gens = [...rows.keys()].sort((a, b) => a - b);
  orderRows(gens, rows, links, people.length, outerSiblingsTo);
  placeRows(gens, rows, people.length);

  let min = Infinity, max = -Infinity;
  for (const row of rows.values()) for (const it of row) {
    min = Math.min(min, it.x);
    max = Math.max(max, it.x + it.width);
  }
  const x = new Map<string, number>();
  const corridors: EngineResult["corridors"] = new Map();
  for (const g of gens) for (const it of rows.get(g)!) {
    it.ids.forEach((id, i) => x.set(id, Math.round(it.x - min) + i * PARTNER_STEP));
    if (it.family) {
      const own = corridors.get(it.family) ?? new Map<number, number>();
      own.set(g, Math.round(it.x - min) + CORRIDOR_W / 2);
      corridors.set(it.family, own);
    }
  }
  return { x, corridors, width: Math.max(CARD_W, Math.round(max - min)), blocks: gens.flatMap((g) => rows.get(g)!.filter((i) => i.ids.length).map((i) => i.ids)) };
}

/** Position of a port on its row, in ranks: the block's place plus where in the block it is. */
const rank = (item: Item, dx: number) => item.at + dx / (item.width + 1);

function orderRows(gens: number[], rows: Map<number, Item[]>, links: Link[], size: number, outerSiblingsTo: number) {
  const above = new Map<number, Link[]>();
  for (const l of links) push(above, l.to[0].item.gen, l);
  const cards = new Map(links.map((l) => [l, new Set(l.to.map((t) => t.item)).size]));
  const span = (l: Link) => {
    if (l.to.length < 2) return 0;
    let lo = l.to[0], hi = l.to[0];
    for (const t of l.to) {
      if (t.item.at < lo.item.at) lo = t;
      if (t.item.at > hi.item.at) hi = t;
    }
    let s = (hi.item.at - lo.item.at + 1 - cards.get(l)!) * 0.5;
    // a partner standing between brothers and sisters
    if (lo !== hi && lo.item.gen <= outerSiblingsTo) s += 0.05 * ((lo.item.width - lo.dx + hi.dx) / PARTNER_STEP - 0.8);
    return s;
  };
  /** How much worse (or, below zero, better) it gets when `v`, just right of `u`, changes places with it. */
  const swapCost = (u: Item, v: Item) => {
    let cost = 0;
    for (const p of u.up) for (const q of v.up) {
      if (p.link === q.link) continue;
      cost += Math.sign(rank(q.link.from, q.link.fromDx) - rank(p.link.from, p.link.fromDx));
    }
    for (const p of u.down) for (const q of v.down) for (const a of p.link.to) for (const b of q.link.to) cost += Math.sign(rank(b.item, b.dx) - rank(a.item, a.dx));
    const touched = new Set([...u.up, ...v.up].map((p) => p.link));
    for (const l of touched) cost -= span(l);
    [u.at, v.at] = [v.at, u.at];
    for (const l of touched) cost += span(l);
    [u.at, v.at] = [v.at, u.at];
    return cost;
  };
  const gapCost = (g: number) => {
    const ls = above.get(g);
    if (!ls) return 0;
    // crossings: pairs of parent→child lines whose ends are in opposite order
    const es = ls.flatMap((l) => {
      const a = rank(l.from, l.fromDx);
      return l.to.map((t) => ({ a, b: rank(t.item, t.dx) }));
    });
    es.sort((p, q) => p.a - q.a || p.b - q.b);
    const targets = [...new Set(es.map((e) => e.b))].sort((p, q) => p - q);
    const index = new Map(targets.map((v, i) => [v, i + 1]));
    const bit = new Int32Array(targets.length + 1);
    let cross = 0, seen = 0;
    for (const e of es) {
      const i = index.get(e.b)!;
      let before = 0;
      for (let j = i; j > 0; j -= j & -j) before += bit[j];
      cross += seen++ - before;
      for (let j = i; j < bit.length; j += j & -j) bit[j]++;
    }
    // spread: cards of other families standing between a family's children
    let spread = 0;
    for (const l of ls) spread += span(l);
    return cross + spread;
  };
  const cost = new Map(gens.map((g) => [g, gapCost(g)]));
  const total = () => gens.reduce((s, g) => s + cost.get(g)!, 0);
  const apply = (g: number, row: Item[]) => {
    rows.set(g, row);
    row.forEach((it, i) => (it.at = i));
  };
  const barycentre = (ports: Port[], up: boolean) => {
    if (!ports.length) return null;
    const v = ports.flatMap((p) => (up ? [rank(p.link.from, p.link.fromDx) - (p.dx / 1e6)] : p.link.to.map((t) => rank(t.item, t.dx)))).sort((a, b) => a - b);
    return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
  };
  const enough = outerSiblingsTo === -Infinity ? 0.5 : 1e-6;
  if (total() < enough) return;
  let best = total();
  let kept = new Map([...rows].map(([g, r]) => [g, [...r]]));
  const sweeps = size > 2000 ? 4 : size > 600 ? 10 : 24;
  const swaps = size > 2000 ? 1 : size > 600 ? 2 : 8;
  const reduce = () => {
    // walk each block past its neighbours, both ways, and leave it where the row is best
    const reach = size > 600 ? 4 : 12;
    const exchange = (row: Item[], i: number) => {
      const [u, v] = [row[i], row[i + 1]];
      row[i] = v;
      row[i + 1] = u;
      v.at = i;
      u.at = i + 1;
    };
    for (let round = 0; round < swaps; round++) {
      let better = false;
      for (const g of gens) {
        const row = rows.get(g)!;
        for (const it of [...row]) {
          const from = it.at;
          let bestAt = from, bestCost = 0;
          for (const dir of [1, -1]) {
            let cost = 0;
            for (let n = 0; n < reach && row[it.at + dir]; n++) {
              const i = dir > 0 ? it.at : it.at - 1;
              cost += swapCost(row[i], row[i + 1]);
              exchange(row, i);
              if (cost < bestCost - 1e-9) {
                bestCost = cost;
                bestAt = it.at;
              }
            }
            while (it.at !== from) exchange(row, dir > 0 ? it.at - 1 : it.at);
          }
          while (it.at !== bestAt) exchange(row, bestAt > it.at ? it.at : it.at - 1);
          if (bestAt !== from) better = true;
        }
      }
      if (!better) break;
    }
    for (const g of gens) cost.set(g, gapCost(g));
  };
  const keep = () => {
    const now = total();
    if (now >= best - 1e-9) return false;
    best = now;
    kept = new Map([...rows].map(([g, r]) => [g, [...r]]));
    return true;
  };
  // Several starts, always the same ones: a single start can stop at an order that no single move
  // improves although exchanging two whole families would.
  const start = new Map([...rows].map(([g, r]) => [g, [...r]]));
  const starts = size > 2000 ? 1 : size > 600 ? 2 : 6;
  for (let k = 0; k < starts && best >= enough; k++) {
    if (k) {
      gens.forEach((g, i) => apply(g, shuffled(start.get(g)!, k, i)));
      for (const g of gens) cost.set(g, gapCost(g));
    }
    improve(k);
  }
  for (const g of gens) apply(g, kept.get(g)!);
  function improve(k: number) {
  reduce();
  keep();
  let quiet = 0;
  for (let s = 0; s < sweeps && best >= enough && quiet < 8; s++) {
    const down = (s + k) % 2 === 0;
    for (const g of down ? gens : [...gens].reverse()) {
      const row = rows.get(g)!;
      const want = new Map(row.map((it) => [it, barycentre(down ? it.up : it.down, down) ?? it.at]));
      apply(g, [...row].sort((a, b) => want.get(a)! - want.get(b)! || (k % 2 ? b.at - a.at : a.at - b.at)));
    }
    for (const g of gens) cost.set(g, gapCost(g));
    if (s % 4 < 2) reduce();
    quiet = keep() ? 0 : quiet + 1;
  }
  }
}

/** Start 1 mirrors the family order; the others exchange neighbours in a fixed pattern. */
function shuffled(row: Item[], k: number, i: number): Item[] {
  if (k === 1) return [...row].reverse();
  const out = [...row];
  for (let j = 0; j + 1 < out.length; j++) if (((j + 1) * 7 + i * 5 + k * 3) % 4 < 2) [out[j], out[j + 1]] = [out[j + 1], out[j]];
  return out;
}

/** Least squares on one row with a minimum distance between neighbours (pool adjacent violators). */
function project(row: Item[], want: number[], weight: number[]) {
  const offset: number[] = [0];
  for (let i = 1; i < row.length; i++) offset[i] = offset[i - 1] + row[i - 1].width + SIBLING_GAP;
  const pools: { sum: number; w: number; n: number }[] = [];
  for (let i = 0; i < row.length; i++) {
    pools.push({ sum: (want[i] - offset[i]) * weight[i], w: weight[i], n: 1 });
    while (pools.length > 1) {
      const b = pools[pools.length - 1], a = pools[pools.length - 2];
      if (a.sum / a.w <= b.sum / b.w) break;
      pools.splice(-2, 2, { sum: a.sum + b.sum, w: a.w + b.w, n: a.n + b.n });
    }
  }
  let i = 0;
  for (const p of pools) for (let k = 0; k < p.n; k++, i++) row[i].x = p.sum / p.w + offset[i];
}

function placeRows(gens: number[], rows: Map<number, Item[]>, size: number) {
  for (const g of gens) {
    let x = 0;
    for (const it of rows.get(g)!) {
      it.x = x;
      x += it.width + SIBLING_GAP;
    }
    for (const it of rows.get(g)!) it.x -= x / 2;
  }
  const middle = (l: Link) => {
    let lo = Infinity, hi = -Infinity;
    for (const t of l.to) {
      const c = t.item.x + t.dx;
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    return (lo + hi) / 2;
  };
  const rounds = size > 2000 ? 12 : size > 600 ? 40 : 160;
  const sweep = (list: number[], up: number, down: number) => {
    let shift = 0;
    for (const g of list) {
      const row = rows.get(g)!;
      const mids = new Map<Link, number>();
      const mid = (l: Link) => {
        if (!mids.has(l)) mids.set(l, middle(l));
        return mids.get(l)!;
      };
      const want: number[] = [], weight: number[] = [];
      row.forEach((it, i) => {
        let sum = 0, w = 0;
        if (up) for (const p of it.up) {
          sum += (it.x + p.link.from.x + p.link.fromDx - mid(p.link)) * up;
          w += up;
        }
        if (down) for (const p of it.down) {
          sum += (mid(p.link) - p.dx) * down;
          w += down;
        }
        want[i] = w ? sum / w : it.x;
        weight[i] = w || 0.01;
      });
      const old = row.map((it) => it.x);
      project(row, want, weight);
      row.forEach((it, i) => (shift = Math.max(shift, Math.abs(it.x - old[i]))));
    }
    return shift;
  };
  const up = [...gens].reverse();
  // Where families cross, the two directions can push each other further out every round. The
  // shortest state is remembered, and taken back as soon as the lines grow clearly longer again.
  const links = [...new Set([...rows.values()].flatMap((row) => row.flatMap((it) => it.down.map((p) => p.link))))];
  const length = () => links.reduce((s, l) => s + reach(l), 0);
  const reach = (l: Link) => {
    const ends = [l.from.x + l.fromDx, ...l.to.map((t) => t.item.x + t.dx)];
    return Math.max(...ends) - Math.min(...ends);
  };
  const guarded = (step: () => number, still: number) => {
    let best = length();
    let at = gens.map((g) => rows.get(g)!.map((it) => it.x));
    for (let s = 0; s < rounds; s++) {
      const shift = step();
      const now = length();
      if (now < best) {
        best = now;
        at = gens.map((g) => rows.get(g)!.map((it) => it.x));
      } else if (now > best * 1.1 + CARD_W) {
        gens.forEach((g, i) => rows.get(g)!.forEach((it, j) => (it.x = at[i][j])));
        break;
      }
      if (shift < still) break;
    }
  };
  guarded(() => Math.max(sweep(up, 0, 1), sweep(gens, 1, 0)), 0.2);
  // settle: both pulls at once, so neither parents nor children give way entirely
  guarded(() => Math.max(sweep(up, 1, 1), sweep(gens, 1, 1)), 0.05);
}
