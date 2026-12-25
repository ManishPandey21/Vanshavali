import { NODE_H, NODE_W, ROW_H, lineKind, type Layout } from "./treeLayout";
import { barPath, familyLines, HOP_R, canJoinCouple, type FamilyUnit, type UnitChild } from "./familyLines";

type Point = { x: number; y: number };
export interface FamilyRoute { d: string; points: Point[] }
export const parentRouteKey = (e: Layout["edges"][number]) => JSON.stringify([e.source, e.target, e.type, e.lineage]);
export const unionRouteKey = (c: Layout["couples"][number]) => JSON.stringify([[c.a, c.b].sort(), c.type]);
export const linkRouteKey = (c: NonNullable<Layout["links"]>[number]) => JSON.stringify([[c.a, c.b].sort(), c.kind]);

const route = (points: Point[]): FamilyRoute => ({ points, d: points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") });

const LANE_TOP = 12;
/** Above a card: room for its "Son" / "Daughter" tag. */
const LANE_BOTTOM = 31;
const LANE_STEP = 9;
/** Where a child has two sets of parents, their lines arrive side by side instead of on top of each other. */
const PORT = 14;
/** Lines that pass over cards (partners who cannot stand together) run just above the tags. */
const OVER_STEP = 9;
/** …and leave each card beside its middle, where the parents' line arrives. */
const OVER_PORT = 46;

/** For each line that must pass over other cards of its row, how many such lines are below it. */
function overRow(layout: Layout, lines: readonly { key: string; a: string; b: string }[]) {
  const lane = new Map<string, number>();
  const rows = new Map<number, { lo: number; hi: number; lane: number }[]>();
  const x = (id: string) => layout.nodes.get(id)!.x;
  const span = (l: { a: string; b: string }) => Math.abs(x(l.a) - x(l.b));
  for (const l of [...lines].sort((p, q) => span(p) - span(q) || p.key.localeCompare(q.key))) {
    const y = layout.nodes.get(l.a)!.y;
    const lo = Math.min(x(l.a), x(l.b)), hi = Math.max(x(l.a), x(l.b)) + NODE_W;
    const row = rows.get(y) ?? [];
    let at = 0;
    while (row.some((r) => r.lane === at && r.lo < hi && lo < r.hi)) at++;
    row.push({ lo, hi, lane: at });
    rows.set(y, row);
    lane.set(l.key, at);
  }
  return lane;
}
const overLines = (layout: Layout) => [
  ...[...layout.couples.map((c) => ({ key: `union:${unionRouteKey(c)}`, a: c.a, b: c.b })), ...(layout.ties ?? []).map((c) => ({ key: `tie:${unionRouteKey({ ...c, type: TIE })}`, a: c.a, b: c.b }))]
    .filter((c) => layout.nodes.get(c.a)!.y === layout.nodes.get(c.b)!.y && !canJoinCouple(layout, c.a, c.b)),
  ...(layout.links ?? []).filter((l) => layout.nodes.get(l.a)!.y === layout.nodes.get(l.b)!.y).map((l) => ({ key: `link:${linkRouteKey(l)}`, a: l.a, b: l.b })),
];
export const TIE = "co_parent";
/** Room kept free above the cards of every row. */
const laneBottom = (layout: Layout) => {
  const lanes = overRow(layout, overLines(layout));
  return LANE_BOTTOM + (lanes.size ? (Math.max(...lanes.values()) + 1) * OVER_STEP : 0);
};
const rowHeight = (layout: Layout) => layout.rowH ?? ROW_H;

interface Bar {
  unit: FamilyUnit;
  component: number;
  /** Top of the row of children (or of the row a longer line passes through). */
  y: number;
  /** Where the line comes in from above. */
  from: number;
  /** Where the bar before this one ended, for a line that has already passed a row. */
  first: boolean;
  drops: { child: UnitChild; x: number }[];
  /** The free place in the next row for the part that goes on. */
  through: number | null;
  lo: number;
  hi: number;
  lane: number;
  lanes: number;
}

/**
 * The horizontal bars between generations, each with a height of its own ("lane") where two would
 * otherwise overlap, stacked so that as few lines as possible cross.
 */
function bars(layout: Layout, units: readonly FamilyUnit[]): { all: Bar[]; fallback: Layout["edges"]; lanes: number } {
  const step = rowHeight(layout);
  const groups = new Map(layout.groups?.map((g) => [g.index, g]));
  const fallback: Layout["edges"] = [];
  const all: Bar[] = [];
  const setsOf = new Map<string, FamilyUnit[]>();
  for (const u of units) for (const c of u.children) if (!setsOf.get(c.id)?.includes(u)) setsOf.set(c.id, [...(setsOf.get(c.id) ?? []), u]);
  for (const us of setsOf.values()) us.sort((a, b) => a.x - b.x || a.key.localeCompare(b.key));
  let detours = 0;
  for (const unit of units) {
    const count = new Map<string, number>();
    for (const c of unit.children) count.set(c.id, (count.get(c.id) ?? 0) + 1);
    // the same parent recorded twice for one child, or parents of different kinds (birth father,
    // adoptive mother): each fact keeps a line of its own style
    const apart = (c: UnitChild) => count.get(c.id)! > 1 || new Set(c.edges.map(lineKind)).size > 1;
    fallback.push(...unit.children.filter(apart).flatMap((c) => c.edges));
    const children = unit.children.filter((c) => !apart(c));
    if (!children.length) continue;
    const parent = layout.nodes.get(unit.parents[0])!;
    const n = parent.node;
    const component = "component" in n && typeof n.component === "number" ? n.component : 0;
    const childY = new Map(children.map((c) => [c.id, layout.nodes.get(c.id)!.y]));
    const last = Math.max(...childY.values());
    const own = layout.corridors?.get(unit.key);
    const group = groups.get(component);
    let detour: number | null = null;
    let from = unit.x;
    const stops = [...new Set([...childY.values(), ...(own?.keys() ?? [])])].filter((y) => y > parent.y);
    for (let y = parent.y + step; y < last - 1; y += step) if (!stops.some((s) => Math.abs(s - y) < 1)) stops.push(y);
    stops.sort((a, b) => a - b);
    for (const y of stops) {
      const drops = children.filter((c) => childY.get(c.id) === y).map((child) => {
        const sets = setsOf.get(child.id)!;
        return { child, x: layout.nodes.get(child.id)!.x + NODE_W / 2 + (sets.indexOf(unit) - (sets.length - 1) / 2) * PORT * 2 / Math.max(1, sets.length - 1) };
      });
      let through: number | null = null;
      if (y < last) {
        through = own?.get(y) ?? null;
        if (through === null) {
          detour ??= (group ? group.x + group.width : layout.width) + 16 + 10 * detours++;
          through = detour;
        }
      }
      const xs = [from, ...drops.map((d) => d.x), ...(through === null ? [] : [through])];
      all.push({ unit, component, y, from, first: from === unit.x && y === stops[0], drops, through, lo: Math.min(...xs), hi: Math.max(...xs), lane: 0, lanes: 1 });
      if (through !== null) from = through;
    }
  }
  const gaps = new Map<string, Bar[]>();
  for (const b of all) {
    const key = `${b.component}:${b.y}`;
    gaps.set(key, [...(gaps.get(key) ?? []), b]);
  }
  let lanes = 1;
  for (const gap of gaps.values()) lanes = Math.max(lanes, stack(gap));
  return { all, fallback, lanes };
}

const PAD = 10;
const meets = (a: Bar, b: Bar) => a.lo - PAD < b.hi && b.lo - PAD < a.hi;
/** Lines crossed (and lines drawn on top of each other, far worse) when `a` is the higher bar. */
function stackCost(a: Bar, b: Bar) {
  let cost = b.from > a.lo + 1 && b.from < a.hi - 1 ? 1 : 0;
  for (const x of [...a.drops.map((d) => d.x), ...(a.through === null ? [] : [a.through])]) {
    if (x > b.lo + 1 && x < b.hi - 1) cost++;
    if (Math.abs(x - b.from) < 5) cost += 50;
  }
  return cost;
}

function stack(gap: Bar[]): number {
  gap.sort((a, b) => a.lo - b.lo || a.hi - b.hi || a.unit.key.localeCompare(b.unit.key));
  // groups of bars that touch, directly or through others
  const clusters: Bar[][] = [];
  let end = -Infinity;
  for (const b of gap) {
    if (!clusters.length || b.lo - PAD >= end) clusters.push([]);
    clusters[clusters.length - 1].push(b);
    end = Math.max(clusters[clusters.length - 1].length === 1 ? -Infinity : end, b.hi);
  }
  let most = 1;
  for (const c of clusters) {
    let order = [...c];
    if (c.length > 1 && c.length <= 60) {
      const cost = (a: Bar, b: Bar) => (meets(a, b) ? stackCost(a, b) : 0);
      for (let round = 0; round < 6; round++) {
        let moved = false;
        for (const b of [...order]) {
          const rest = order.filter((x) => x !== b);
          let at = 0, best = Infinity;
          const old = order.indexOf(b);
          let here = rest.reduce((s, x) => s + cost(b, x), 0);
          for (let i = 0; i <= rest.length; i++) {
            if (i > 0) here += cost(rest[i - 1], b) - cost(b, rest[i - 1]);
            if (here < best - 1e-9 || (Math.abs(here - best) < 1e-9 && i === old)) {
              best = here;
              at = i;
            }
          }
          if (at !== old) moved = true;
          rest.splice(at, 0, b);
          order = rest;
        }
        if (!moved) break;
      }
    }
    const placed: Bar[] = [];
    for (const b of order) {
      // as high as the bars that must stay above it allow; two that need no order may swap freely
      b.lane = placed.reduce((l, x) => (meets(x, b) ? Math.max(l, x.lane + 1) : l), 0);
      placed.push(b);
    }
    const lanes = Math.max(...c.map((b) => b.lane)) + 1;
    for (const b of c) b.lanes = lanes;
    most = Math.max(most, lanes);
  }
  return most;
}

/** Give a crowded chart taller gaps, the same for every generation, so parallel bars stay apart. */
export function spaceRows(layout: Layout): Layout {
  const { lanes } = bars(layout, familyLines(layout).units);
  const rowH = Math.min(ROW_H * 2.5, Math.max(ROW_H, NODE_H + LANE_TOP + laneBottom(layout) + (lanes - 1) * LANE_STEP));
  if (rowH === ROW_H) return layout;
  const f = rowH / ROW_H;
  const groups = layout.groups?.map((g) => ({ ...g }));
  // each shelf of groups moves down by what the shelves above it have grown
  const shelves = [...new Set(groups?.map((g) => g.y) ?? [0])].sort((a, b) => a - b);
  const newTop = new Map<number, number>();
  let grown = 0;
  for (const top of shelves) {
    newTop.set(top, top + grown);
    const tallest = groups ? Math.max(...groups.filter((g) => g.y === top).map((g) => g.height)) : layout.height;
    grown += (tallest - NODE_H) * (f - 1);
  }
  const place = (y: number) => {
    const top = shelves.filter((s) => s <= y).pop() ?? 0;
    return Math.round(newTop.get(top)! + (y - top) * f);
  };
  const nodes = new Map([...layout.nodes].map(([id, n]) => [id, { ...n, y: place(n.y) }]));
  groups?.forEach((g) => {
    g.height = (g.height - NODE_H) * f + NODE_H;
    g.y = newTop.get(g.y)!;
  });
  const rows = layout.groups ? new Map([...layout.rows].map(([y, ids]) => [place(y), ids])) : layout.rows;
  const corridors = layout.corridors && new Map([...layout.corridors].map(([k, own]) => [k, new Map([...own].map(([y, x]) => [place(y), x]))]));
  return { ...layout, nodes, rows, corridors, ...(groups ? { groups } : {}), rowH, height: layout.height + grown };
}

/**
 * One set of lines per family: down from the ring, along one bar shared by brothers and sisters,
 * down to each child. A line that skips a generation goes through the place the layout kept free
 * for it in that row, or round the side when cards were moved by hand.
 */
export function routeFamilyUnits(layout: Layout, units: FamilyUnit[], parentRoutes: ReadonlyMap<string, FamilyRoute> = new Map()) {
  const { all, fallback } = bars(layout, units);
  const most = new Map<string, number>();
  for (const b of all) most.set(`${b.component}:${b.y}`, Math.max(most.get(`${b.component}:${b.y}`) ?? 1, b.lanes));
  const barY = new Map<Bar, number>();
  const bottom = laneBottom(layout);
  const paths = all.map((b, i) => {
    // a bar with no neighbour sits at mid-height; stacked ones share the space around it
    const rows = most.get(`${b.component}:${b.y}`)!;
    const space = rowHeight(layout) - NODE_H - LANE_TOP - bottom;
    const gap = rows > 1 ? space / (rows - 1) : 0;
    const y = b.y - bottom - space + (rows > 1 ? gap * (b.lane + Math.floor((rows - b.lanes) / 2)) : space / 2);
    barY.set(b, y);
    const start = b.first ? b.unit.y : barY.get(all[i - 1])!;
    const trunk = route([{ x: b.from, y: start }, { x: b.from, y }]);
    const bar = route([{ x: b.lo, y }, { x: b.hi, y }]);
    const drops = b.drops.map((d) => ({ child: d.child, route: route([{ x: d.x, y }, { x: d.x, y: b.y }]) }));
    return { key: `${b.unit.key}:${b.y}`, unit: b.unit, trunk, bar, drops, through: b.through, hops: [] as number[] };
  });
  // Use the routes that are actually drawn, including side channels for skipped rows.
  // The upstream logical-unit geometry is insufficient after safe routing/lane assignment.
  const unitEdges = new Set(units.flatMap((u) => u.children.flatMap((c) => c.edges)));
  const individual = [...new Set([...fallback, ...layout.edges.filter((e) => !unitEdges.has(e))])]
    .flatMap((e) => {
      const r = parentRoutes.get(parentRouteKey(e));
      return r ? [{ key: `parent:${parentRouteKey(e)}`, routes: [r] }] : [];
    });
  const verticals = [...paths.map((p) => ({ key: p.key, routes: [p.trunk, ...p.drops.map((d) => d.route)] })), ...individual]
    .flatMap((p) => p.routes.flatMap((r) => r.points.slice(1).flatMap((b, i) => {
      const a = r.points[i];
      return a.x === b.x ? [{ key: p.key, x: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) }] : [];
    }))).sort((a, b) => a.x - b.x);
  for (const p of paths) {
    const [left, right] = p.bar.points;
    const junctions = [p.trunk.points[p.trunk.points.length - 1].x, ...p.drops.map((d) => d.route.points[0].x), ...(p.through === null ? [] : [p.through])];
    let lo = 0, hi = verticals.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (verticals[mid].x <= left.x + HOP_R) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < verticals.length; i++) {
      const v = verticals[i];
      if (v.x >= right.x - HOP_R) break;
      if (v.key === p.key || v.x <= left.x + HOP_R || !(v.lo < left.y && left.y < v.hi)) continue;
      if (junctions.some((x) => Math.abs(x - v.x) < HOP_R * 2)) continue;
      if (p.hops.length && v.x - p.hops[p.hops.length - 1] < HOP_R * 2) continue;
      p.hops.push(v.x);
    }
    p.bar.d = barPath(left.x, right.x, left.y, p.hops);
  }
  return { paths, fallback: [...new Set(fallback)], width: Math.max(layout.width, ...paths.flatMap((p) => p.trunk.points.map((n) => n.x))) };
}

/** Geometry only: every path corresponds to a recorded edge/link. Long links use the
 * channel reserved by layoutFamily, and unrelated parent sets never share a bus.
 */
export function routeFamily(layout: Layout) {
  const parents = new Map<string, Set<string>>();
  for (const e of layout.edges) {
    const ids = parents.get(e.target) ?? new Set<string>();
    ids.add(e.source);
    parents.set(e.target, ids);
  }
  const parentPaths = new Map<string, FamilyRoute>();
  const unionPaths = new Map<string, FamilyRoute>();
  const linkPaths = new Map<string, FamilyRoute>();
  const component = (id: string) => {
    const n = layout.nodes.get(id)!.node;
    return "component" in n && typeof n.component === "number" ? n.component : 0;
  };
  const groups = new Map(layout.groups?.map((g) => [g.index, g]));
  const buses = new Map<string, Set<string>>();
  const busOf = (e: Layout["edges"][number]) => JSON.stringify([component(e.source), layout.nodes.get(e.source)!.y, layout.nodes.get(e.target)!.y]);
  const familyOf = (e: Layout["edges"][number]) => JSON.stringify([[...parents.get(e.target) ?? []].sort(), e.type, e.lineage]);
  const parallelParents = new Map<string, string[]>();
  for (const e of layout.edges) {
    const key = JSON.stringify([e.source, e.target]);
    const ids = parallelParents.get(key) ?? [];
    ids.push(parentRouteKey(e));
    parallelParents.set(key, ids);
  }
  for (const ids of parallelParents.values()) ids.sort();
  const portOffset = (e: Layout["edges"][number]) => {
    const keys = parallelParents.get(JSON.stringify([e.source, e.target]))!;
    return (keys.indexOf(parentRouteKey(e)) - (keys.length - 1) / 2) * Math.min(12, 40 / Math.max(1, keys.length - 1));
  };
  for (const e of layout.edges) {
    const s = layout.nodes.get(e.source)!, t = layout.nodes.get(e.target)!;
    if (t.y - s.y !== rowHeight(layout)) continue;
    const ids = buses.get(busOf(e)) ?? new Set<string>();
    ids.add(familyOf(e));
    buses.set(busOf(e), ids);
  }
  const busOrder = new Map([...buses].map(([key, ids]) => [key, [...ids].sort()]));
  const side: { key: string; a: string; b: string; into: Map<string, FamilyRoute>; offset?: number }[] = [];
  for (const e of layout.edges) {
    const s = layout.nodes.get(e.source)!, t = layout.nodes.get(e.target)!;
    const key = parentRouteKey(e);
    if (t.y - s.y !== rowHeight(layout)) {
      side.push({ key: `parent:${key}`, a: e.source, b: e.target, into: parentPaths, offset: portOffset(e) });
      continue;
    }
    const families = busOrder.get(busOf(e))!;
    const lane = families.indexOf(familyOf(e));
    const y = s.y + NODE_H + 12 + (rowHeight(layout) - NODE_H - 24) * (lane + 1) / (families.length + 1);
    const x1 = s.x + NODE_W / 2 + portOffset(e), x2 = t.x + NODE_W / 2 + portOffset(e);
    parentPaths.set(key, route([{ x: x1, y: s.y + NODE_H }, { x: x1, y }, { x: x2, y }, { x: x2, y: t.y }]));
  }

  const above: { key: string; a: string; b: string; into: Map<string, FamilyRoute> }[] = [];
  const parallelUnions = new Map<string, string[]>();
  for (const c of layout.couples) {
    const key = JSON.stringify([c.a, c.b].sort());
    const ids = parallelUnions.get(key) ?? [];
    ids.push(unionRouteKey(c));
    parallelUnions.set(key, ids);
  }
  for (const ids of parallelUnions.values()) ids.sort();
  for (const c of layout.couples) {
    const a = layout.nodes.get(c.a)!, b = layout.nodes.get(c.b)!;
    const key = unionRouteKey(c);
    if (a.y !== b.y) side.push({ key: `union:${key}`, a: a.y < b.y ? c.a : c.b, b: a.y < b.y ? c.b : c.a, into: unionPaths });
    else if (canJoinCouple(layout, c.a, c.b)) {
      const [left, right] = a.x < b.x ? [a, b] : [b, a];
      const keys = parallelUnions.get(JSON.stringify([c.a, c.b].sort()))!;
      const offset = (keys.indexOf(key) - (keys.length - 1) / 2) * Math.min(9, 40 / Math.max(1, keys.length - 1));
      unionPaths.set(key, route([{ x: left.x + NODE_W, y: left.y + NODE_H / 2 + offset }, { x: right.x, y: right.y + NODE_H / 2 + offset }]));
    } else above.push({ key: `union:${key}`, a: c.a, b: c.b, into: unionPaths });
  }
  for (const l of layout.links ?? []) {
    const a = layout.nodes.get(l.a)!, b = layout.nodes.get(l.b)!;
    const key = linkRouteKey(l);
    if (a.y === b.y) above.push({ key: `link:${key}`, a: l.a, b: l.b, into: linkPaths });
    else side.push({ key: `link:${key}`, a: a.y < b.y ? l.a : l.b, b: a.y < b.y ? l.b : l.a, into: linkPaths });
  }
  for (const c of layout.ties ?? []) {
    const key = unionRouteKey({ ...c, type: TIE });
    const a = layout.nodes.get(c.a)!, b = layout.nodes.get(c.b)!;
    const [left, right] = a.x < b.x ? [a, b] : [b, a];
    if (a.y !== b.y) side.push({ key: `tie:${key}`, a: a.y < b.y ? c.a : c.b, b: a.y < b.y ? c.b : c.a, into: unionPaths });
    else if (canJoinCouple(layout, c.a, c.b)) unionPaths.set(key, route([{ x: left.x + NODE_W, y: left.y + NODE_H / 2 }, { x: right.x, y: right.y + NODE_H / 2 }]));
    else above.push({ key: `tie:${key}`, a: c.a, b: c.b, into: unionPaths });
  }
  const over = overRow(layout, above);
  for (const l of above) {
    const [a, b] = [layout.nodes.get(l.a)!, layout.nodes.get(l.b)!].sort((p, q) => p.x - q.x);
    const y = a.y - LANE_BOTTOM + 1 - OVER_STEP * over.get(l.key)!;
    const x1 = a.x + NODE_W / 2 + OVER_PORT, x2 = b.x + NODE_W / 2 - OVER_PORT;
    l.into.set(l.key.slice(l.key.indexOf(":") + 1), route([{ x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }]));
  }
  const sideGroups = new Map<number, typeof side>();
  for (const l of side) {
    const g = component(l.a);
    const items = sideGroups.get(g) ?? [];
    items.push(l);
    sideGroups.set(g, items);
  }
  for (const [ci, items] of sideGroups) {
    const group = groups.get(ci);
    const right = group ? (group.channel ?? group.x + group.width) : layout.width;
    items.sort((a, b) => a.key.localeCompare(b.key));
    items.forEach((l, i) => {
      const a = layout.nodes.get(l.a)!, b = layout.nodes.get(l.b)!;
      const x = right + 16 + 48 * (i + 1) / (items.length + 1);
      const x1 = a.x + NODE_W / 2 + (l.offset ?? 0), x2 = b.x + NODE_W / 2 + (l.offset ?? 0);
      l.into.set(l.key.slice(l.key.indexOf(":") + 1), route([{ x: x1, y: a.y + NODE_H }, { x: x1, y: a.y + NODE_H + 8 }, { x, y: a.y + NODE_H + 8 }, { x, y: b.y - 8 }, { x: x2, y: b.y - 8 }, { x: x2, y: b.y }]));
    });
  }
  return { parents: parentPaths, unions: unionPaths, links: linkPaths };
}
