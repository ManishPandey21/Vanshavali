import { NODE_H, NODE_W, ROW_H, type Layout } from "./treeLayout";
import { barPath, HOP_R, canJoinCouple, type FamilyUnit, type UnitChild } from "./familyLines";

type Point = { x: number; y: number };
export interface FamilyRoute { d: string; points: Point[] }
export const parentRouteKey = (e: Layout["edges"][number]) => JSON.stringify([e.source, e.target, e.type, e.lineage]);
export const unionRouteKey = (c: Layout["couples"][number]) => JSON.stringify([[c.a, c.b].sort(), c.type]);
export const linkRouteKey = (c: NonNullable<Layout["links"]>[number]) => JSON.stringify([[c.a, c.b].sort(), c.kind]);

const route = (points: Point[]): FamilyRoute => ({ points, d: points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") });

/** Keep the ring/junction presentation without reintroducing a shared rail or a
 * vertical trunk through intervening generations. Parallel/mixed parent facts keep
 * their individually styled routes instead of hiding a fact beneath a shared drop.
 */
export function routeFamilyUnits(layout: Layout, units: FamilyUnit[], parentRoutes: ReadonlyMap<string, FamilyRoute> = new Map()) {
  const fallback: Layout["edges"] = [];
  const batches: { unit: FamilyUnit; children: UnitChild[]; y: number; component: number }[] = [];
  for (const unit of units) {
    const count = new Map<string, number>();
    for (const c of unit.children) count.set(c.id, (count.get(c.id) ?? 0) + 1);
    const byRow = new Map<number, UnitChild[]>();
    for (const child of unit.children) {
      if (count.get(child.id)! > 1 || new Set(child.edges.map((e) => `${e.type}:${e.lineage}`)).size > 1) {
        fallback.push(...child.edges);
        continue;
      }
      const y = layout.nodes.get(child.id)!.y;
      const row = byRow.get(y) ?? [];
      row.push(child);
      byRow.set(y, row);
    }
    const n = layout.nodes.get(unit.parents[0])!.node;
    const component = "component" in n && typeof n.component === "number" ? n.component : 0;
    for (const [y, children] of byRow) batches.push({ unit, children, y, component });
  }
  batches.sort((a, b) => a.component - b.component || a.y - b.y || a.unit.key.localeCompare(b.unit.key));
  const rows = new Map<string, typeof batches>();
  for (const b of batches) {
    const key = `${b.component}:${b.y}`;
    const row = rows.get(key) ?? [];
    row.push(b);
    rows.set(key, row);
  }
  const byComponent = new Map<number, typeof batches>();
  for (const b of batches) {
    const list = byComponent.get(b.component) ?? [];
    list.push(b);
    byComponent.set(b.component, list);
  }
  const groups = new Map(layout.groups?.map((g) => [g.index, g]));
  const paths = batches.map((b) => {
    const row = rows.get(`${b.component}:${b.y}`)!;
    const busY = b.y - 28 - 20 * (row.indexOf(b) + 1) / (row.length + 1);
    const bottom = Math.max(...b.unit.parents.map((id) => layout.nodes.get(id)!.y + NODE_H));
    const adjacent = b.y - (bottom - NODE_H) === ROW_H;
    const group = groups.get(b.component);
    const channelItems = byComponent.get(b.component)!;
    const channel = (group ? group.x + group.width - 72 : layout.width) + 16 + 48 * (channelItems.indexOf(b) + 1) / (channelItems.length + 1);
    const anchor = adjacent ? b.unit.x : channel;
    const trunk = route(adjacent
      ? [{ x: b.unit.x, y: b.unit.y }, { x: b.unit.x, y: busY }]
      : [{ x: b.unit.x, y: b.unit.y }, { x: b.unit.x, y: bottom + 8 }, { x: channel, y: bottom + 8 }, { x: channel, y: busY }]);
    const xs = b.children.map((c) => layout.nodes.get(c.id)!.x + NODE_W / 2);
    const bar = route([{ x: Math.min(anchor, ...xs), y: busY }, { x: Math.max(anchor, ...xs), y: busY }]);
    const drops = b.children.map((child, i) => ({ child, route: route([{ x: xs[i], y: busY }, { x: xs[i], y: b.y }]) }));
    return { key: `${b.unit.key}:${b.y}`, unit: b.unit, trunk, bar, drops, hops: [] as number[] };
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
    const junctions = [p.trunk.points[p.trunk.points.length - 1].x, ...p.drops.map((d) => d.route.points[0].x)];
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
    if (t.y - s.y !== ROW_H) continue;
    const ids = buses.get(busOf(e)) ?? new Set<string>();
    ids.add(familyOf(e));
    buses.set(busOf(e), ids);
  }
  const busOrder = new Map([...buses].map(([key, ids]) => [key, [...ids].sort()]));
  const side: { key: string; a: string; b: string; into: Map<string, FamilyRoute>; offset?: number }[] = [];
  for (const e of layout.edges) {
    const s = layout.nodes.get(e.source)!, t = layout.nodes.get(e.target)!;
    const key = parentRouteKey(e);
    if (t.y - s.y !== ROW_H) {
      side.push({ key: `parent:${key}`, a: e.source, b: e.target, into: parentPaths, offset: portOffset(e) });
      continue;
    }
    const families = busOrder.get(busOf(e))!;
    const lane = families.indexOf(familyOf(e));
    const y = s.y + NODE_H + 12 + (ROW_H - NODE_H - 24) * (lane + 1) / (families.length + 1);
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
  const aboveRows = new Map<string, typeof above>();
  for (const l of above) {
    const key = `${component(l.a)}:${layout.nodes.get(l.a)!.y}`;
    const row = aboveRows.get(key) ?? [];
    row.push(l);
    aboveRows.set(key, row);
  }
  for (const row of aboveRows.values()) {
    row.sort((a, b) => a.key.localeCompare(b.key));
    row.forEach((l, i) => {
      const a = layout.nodes.get(l.a)!, b = layout.nodes.get(l.b)!;
      const y = a.y - 12 - 36 * (i + 1) / (row.length + 1);
      l.into.set(l.key.slice(l.key.indexOf(":") + 1), route([{ x: a.x + NODE_W / 2, y: a.y }, { x: a.x + NODE_W / 2, y }, { x: b.x + NODE_W / 2, y }, { x: b.x + NODE_W / 2, y: b.y }]));
    });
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
    const right = group ? group.x + group.width - 72 : layout.width;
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
