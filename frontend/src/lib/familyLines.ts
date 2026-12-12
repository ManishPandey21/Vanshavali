/**
 * How the chart connects people (ADR-0037). Presentation only: it reads the layout's recorded
 * parent edges and unions and never infers a relationship.
 *
 * - A *unit* is the parents a child hangs from. When both recorded parents are a couple drawn side
 *   by side, the unit is the couple and its children drop from the marriage ring between them;
 *   otherwise each parent is a unit of their own and the line leaves the bottom of their card.
 * - A *family line* is the family a person is born into: a person with no parents in the chart
 *   starts one, and a child follows their father's line where the father is recorded, otherwise
 *   their mother's (or their only parent's). The wife of a founding couple (neither has parents in
 *   the chart) is drawn in her husband's line, as the family's own records would show her. Each line gets a colour, so a wife's parents visibly
 *   connect to her and a husband's to him.
 * - Someone *married in* has no parents in the chart but is the partner of someone who does, or is
 *   the wife in a founding couple.
 */
import type { GraphEdge } from "../api/types";
import { NODE_H, NODE_W, type Layout } from "./treeLayout";

/** Line colours, each ≥ 3:1 on white (WCAG 1.4.11); kept apart from the sex colours below. */
export const LINE_COLOURS = ["#9a3412", "#0f766e", "#6d28d9", "#4d7c0f", "#a16207", "#475569"] as const;
/** Sex at birth: the card's side bar and its ♂ / ♀ mark (never colour alone). */
export const SEX_COLOUR: Record<string, string> = { male: "#2f5d8a", female: "#b0306a" };
export const NEUTRAL_SEX_COLOUR = "#6b5d4d";
export const MARRIED_IN_STROKE = "#9c8667";
/** How far above the nearest child a family's bar runs. */
export const BUS_ABOVE = 38;
/** Radius of the semicircle a bar draws where it crosses another family's line. */
export const HOP_R = 6;

export interface UnitChild {
  id: string;
  /** The recorded parent edges to this child from the unit (one per parent). */
  edges: GraphEdge[];
}

export interface FamilyUnit {
  key: string;
  parents: string[];
  /** Where the children's line starts: the ring between a couple, or the bottom of one card. */
  x: number;
  y: number;
  ring: boolean;
  children: UnitChild[];
  colour: string;
  /** The row of the bar the children's drops leave from, just above the nearest child. */
  busY: number;
  /** Where the bar crosses another family's vertical line: the chart draws a small hop there. */
  hops: number[];
}

export interface FamilyLines {
  units: FamilyUnit[];
  /** Edges that cannot hang from a unit (a contradictory record put the child on or above the parent's row). */
  stray: GraphEdge[];
  lineColour: Map<string, string>;
  marriedIn: Set<string>;
}

const sexOf = (layout: Layout, id: string) => layout.nodes.get(id)?.node.person?.sex_at_birth ?? null;

export function familyLines(layout: Layout): FamilyLines {
  const parentsOf = new Map<string, GraphEdge[]>();
  for (const e of layout.edges) {
    if (!layout.nodes.has(e.source) || !layout.nodes.has(e.target)) continue;
    const list = parentsOf.get(e.target);
    if (list) list.push(e);
    else parentsOf.set(e.target, [e]);
  }

  const partnersOf = new Map<string, Set<string>>();
  for (const c of layout.couples) {
    if (!partnersOf.has(c.a)) partnersOf.set(c.a, new Set());
    if (!partnersOf.has(c.b)) partnersOf.set(c.b, new Set());
    partnersOf.get(c.a)!.add(c.b);
    partnersOf.get(c.b)!.add(c.a);
  }
  const hasParents = (id: string) => !!(parentsOf.get(id) ?? []).length;
  /** The husband of a founding couple's wife: neither of them has parents in the chart. */
  const founderHusband = (id: string) =>
    sexOf(layout, id) === "female" && !hasParents(id) ? [...(partnersOf.get(id) ?? [])].find((p) => sexOf(layout, p) === "male" && !hasParents(p)) : undefined;

  // family lines: memoised walk up, guarded against a cycle in a contradictory record
  const lineOf = new Map<string, string>();
  const line = (id: string, seen = new Set<string>()): string => {
    const known = lineOf.get(id);
    if (known) return known;
    const ups = (parentsOf.get(id) ?? []).map((e) => e.source).filter((p) => !seen.has(p));
    let root = id;
    const husband = ups.length ? undefined : founderHusband(id);
    if (husband && !seen.has(husband)) {
      seen.add(id);
      root = line(husband, seen);
    } else if (ups.length) {
      seen.add(id);
      const father = ups.find((p) => sexOf(layout, p) === "male");
      const mother = ups.find((p) => sexOf(layout, p) === "female");
      root = line(father ?? mother ?? ups[0], seen);
    }
    lineOf.set(id, root);
    return root;
  };
  // colours in reading order (top row first, left to right), so they stay put as the family grows
  const ordered = [...layout.nodes.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  const colourOfRoot = new Map<string, string>();
  const lineColour = new Map<string, string>();
  for (const n of ordered) {
    const root = line(n.node.id);
    if (!colourOfRoot.has(root)) colourOfRoot.set(root, LINE_COLOURS[colourOfRoot.size % LINE_COLOURS.length]);
    lineColour.set(n.node.id, colourOfRoot.get(root)!);
  }

  const marriedIn = new Set<string>();
  for (const [id, ps] of partnersOf) {
    if (hasParents(id)) continue;
    if ([...ps].some(hasParents) || founderHusband(id)) marriedIn.add(id);
  }

  const units = new Map<string, FamilyUnit>();
  const stray: GraphEdge[] = [];
  const unitFor = (parents: string[]): FamilyUnit => {
    const key = [...parents].sort().join("+");
    let u = units.get(key);
    if (!u) {
      const cards = parents.map((p) => layout.nodes.get(p)!);
      if (cards.length === 2) {
        const [l, r] = cards[0].x < cards[1].x ? cards : [cards[1], cards[0]];
        u = { key, parents, x: (l.x + NODE_W + r.x) / 2, y: l.y + NODE_H / 2, ring: true, children: [], colour: "", busY: 0, hops: [] };
      } else {
        u = { key, parents, x: cards[0].x + NODE_W / 2, y: cards[0].y + NODE_H, ring: false, children: [], colour: "", busY: 0, hops: [] };
      }
      units.set(key, u);
    }
    return u;
  };
  for (const [child, edges] of parentsOf) {
    const c = layout.nodes.get(child)!;
    const above = edges.filter((e) => layout.nodes.get(e.source)!.y < c.y);
    stray.push(...edges.filter((e) => !above.includes(e)));
    const used = new Set<GraphEdge>();
    // a recorded couple, side by side on one row: the child hangs from their ring
    for (const a of above) {
      if (used.has(a)) continue;
      const pa = layout.nodes.get(a.source)!;
      const b = above.find(
        (e) => e !== a && !used.has(e) && partnersOf.get(a.source)?.has(e.source) && layout.nodes.get(e.source)!.y === pa.y,
      );
      if (!b) continue;
      used.add(a).add(b);
      unitFor([a.source, b.source]).children.push({ id: child, edges: [a, b] });
    }
    for (const e of above) if (!used.has(e)) unitFor([e.source]).children.push({ id: child, edges: [e] });
  }
  for (const u of units.values()) {
    u.children.sort((a, b) => layout.nodes.get(a.id)!.x - layout.nodes.get(b.id)!.x);
    u.colour = lineColour.get(u.children[0].id) ?? LINE_COLOURS[0];
    u.busY = Math.min(...u.children.map((c) => layout.nodes.get(c.id)!.y)) - BUS_ABOVE;
  }
  const list = [...units.values()];
  addHops(layout, list);
  return { units: list, stray, lineColour, marriedIn };
}

/**
 * Where one family's horizontal bar passes over another family's vertical line (a trunk or a
 * drop), the bar hops over it with a semicircle, so a crossing never reads as a junction.
 * Real junctions (the bar's own trunk and drops) stay plain corners.
 */
function addHops(layout: Layout, units: FamilyUnit[]) {
  const childX = (id: string) => layout.nodes.get(id)!.x + NODE_W / 2;
  const verticals: { x: number; y1: number; y2: number; unit: string }[] = [];
  for (const u of units) {
    verticals.push({ x: u.x, y1: Math.min(u.y, u.busY), y2: Math.max(u.y, u.busY), unit: u.key });
    for (const c of u.children) verticals.push({ x: childX(c.id), y1: u.busY, y2: layout.nodes.get(c.id)!.y, unit: u.key });
  }
  verticals.sort((a, b) => a.x - b.x);
  for (const u of units) {
    const own = [u.x, ...u.children.map((c) => childX(c.id))];
    const lo = Math.min(...own);
    const hi = Math.max(...own);
    const hops: number[] = [];
    // large trees: start at the first vertical inside the bar (sorted by x)
    let i0 = 0;
    for (let a = 0, b = verticals.length; a < b; ) {
      const m = (a + b) >> 1;
      if (verticals[m].x <= lo + HOP_R) a = i0 = m + 1;
      else b = m;
    }
    for (let i = i0; i < verticals.length; i++) {
      const v = verticals[i];
      if (v.x >= hi - HOP_R) break;
      if (v.x <= lo + HOP_R) continue;
      if (v.unit === u.key || !(v.y1 < u.busY && u.busY < v.y2)) continue;
      if (own.some((x) => Math.abs(x - v.x) < HOP_R * 2)) continue; // would land on a real junction
      if (hops.length && v.x - hops[hops.length - 1] < HOP_R * 2) continue; // two lines side by side: one hop
      hops.push(v.x);
    }
    u.hops = hops;
  }
}

/** The bar of a family unit from `lo` to `hi`, hopping over each crossing with a semicircle. */
export function barPath(lo: number, hi: number, y: number, hops: readonly number[]): string {
  let d = `M${lo},${y}`;
  for (const x of hops) d += ` H${x - HOP_R} A${HOP_R},${HOP_R} 0 0 1 ${x + HOP_R},${y}`;
  return `${d} H${hi}`;
}
