import { H_GAP, NODE_H, NODE_W, ROW_H, type Layout } from "./treeLayout";

type Point = { x: number; y: number };
export interface FamilyRoute { d: string; points: Point[] }
export const parentRouteKey = (e: Layout["edges"][number]) => JSON.stringify([e.source, e.target, e.type, e.lineage]);
export const unionRouteKey = (c: Layout["couples"][number]) => JSON.stringify([[c.a, c.b].sort(), c.type]);
export const linkRouteKey = (c: NonNullable<Layout["links"]>[number]) => JSON.stringify([[c.a, c.b].sort(), c.kind]);

const route = (points: Point[]): FamilyRoute => ({ points, d: points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") });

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
    else if (Math.abs(Math.abs(a.x - b.x) - NODE_W - H_GAP) < 0.1) {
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
