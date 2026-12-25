/**
 * How the chart connects people (ADR-0037). Presentation only: it reads the layout's recorded
 * parent edges and unions and never infers a relationship.
 *
 * - A *unit* is the parents a child hangs from. Two recorded parents are one unit, so their
 *   children share one line (ADR-0048): it drops from the marriage ring when a marriage is
 *   recorded, and from a plain single tie between the two cards when none is. The tie is not a
 *   marriage line and says nothing about one. A lone parent's line leaves the bottom of their card.
 * - A *family line* is the family a person is born into: a person with no parents in the chart
 *   starts one, and a child follows their father's line where the father is recorded, otherwise
 *   their mother's (or their only parent's). The wife of a founding couple (neither has parents in
 *   the chart) is drawn in her husband's line, as the family's own records would show her. Each line gets a colour (ADR-0049): one for the
 *   chosen person's own line, which comes down through their father, one for the family their mother
 *   was born into, and others for the families of in-laws.
 * - Someone *married in* has no parents in the chart but is the partner of someone who does, or is
 *   the wife in a founding couple.
 */
import type { GraphEdge } from "../api/types";
import { familyKey, parentGroups } from "./familyEngine";
import { COUPLE_GAP, NODE_H, NODE_W, lineKind, type Layout } from "./treeLayout";

/** Line colours, each ≥ 3:1 on white (WCAG 1.4.11); kept apart from the sex colours below. */
export const PATERNAL = "#9a3412";
export const MATERNAL = "#6d28d9";
export const OTHER_FAMILIES = ["#0f766e", "#4d7c0f", "#a16207", "#475569"] as const;
export const MARRIAGE = "#b4441c";
/** Sex at birth: only the small ♂ / ♀ sign on a card (ADR-0050 §2). */
export const SEX_COLOUR: Record<string, string> = { male: "#2f5d8a", female: "#b0306a" };
export const NEUTRAL_SEX_COLOUR = "#6b5d4d";
export const MARRIED_IN_STROKE = "#9c8667";
/** Living, passed away, not known: one colour each in every view, chart and export (ADR-0050 §2). */
export const STATUS_COLOUR = { living: "#22643a", deceased: "#6b5a4a", unknown: "#756a63" } as const;
export const statusColour = (status: string | null | undefined) => STATUS_COLOUR[status as keyof typeof STATUS_COLOUR] ?? STATUS_COLOUR.unknown;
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
  /** Two parents without a recorded marriage: joined by a single plain line. */
  tie: boolean;
  /** Both parents stand next to each other. */
  beside: boolean;
  children: UnitChild[];
  colour: string;
}

export interface FamilyLines {
  units: FamilyUnit[];
  /** Edges that cannot hang from a unit (a contradictory record put the child on or above the parent's row). */
  stray: GraphEdge[];
  lineColour: Map<string, string>;
  marriedIn: Set<string>;
}

const sexOf = (layout: Layout, id: string) => layout.nodes.get(id)?.node.person?.sex_at_birth ?? null;

/** Focused ancestor branches can leave extra space between spouses. A bridge is
 * safe whenever that space is clear, not only when its width is exactly COUPLE_GAP. */
export function canJoinCouple(layout: Layout, a: string, b: string): boolean {
  const aa = layout.nodes.get(a)!, bb = layout.nodes.get(b)!;
  const [left, right] = aa.x < bb.x ? [aa, bb] : [bb, aa];
  if (left.y !== right.y || right.x - left.x - NODE_W < COUPLE_GAP - 0.1) return false;
  return ![...layout.nodes.values()].some((n) => n !== aa && n !== bb && n.y === left.y && n.x < right.x && n.x + NODE_W > left.x + NODE_W);
}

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
  // the chosen person's father's and mother's families always have the same two colours
  const colourOfRoot = new Map<string, string>();
  const start = layout.linesOf ?? (layout.noRootHighlight ? null : layout.rootId);
  const chosen = start && layout.nodes.has(start) ? start : null;
  if (chosen) {
    // someone who married in, with no parents here, is seen as part of the family they joined
    const who = hasParents(chosen) ? chosen : ([...(partnersOf.get(chosen) ?? [])].find(hasParents) ?? chosen);
    const ups = (parentsOf.get(who) ?? []).map((e) => e.source);
    const mother = ups.find((p) => sexOf(layout, p) === "female");
    colourOfRoot.set(line(who), mother && ups.every((p) => p === mother) ? MATERNAL : PATERNAL);
    if (mother && !colourOfRoot.has(line(mother))) colourOfRoot.set(line(mother), MATERNAL);
  }
  // the others in reading order (top row first, left to right), so they stay put as the family grows
  const palette = chosen ? OTHER_FAMILIES : [PATERNAL, ...OTHER_FAMILIES];
  let next = 0;
  const ordered = [...layout.nodes.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  const lineColour = new Map<string, string>();
  for (const n of ordered) {
    const root = line(n.node.id);
    if (!colourOfRoot.has(root)) colourOfRoot.set(root, palette[next++ % palette.length]);
    lineColour.set(n.node.id, colourOfRoot.get(root)!);
  }

  const marriedIn = new Set<string>();
  for (const [id, ps] of partnersOf) {
    if (hasParents(id)) continue;
    if ([...ps].some(hasParents) || founderHusband(id)) marriedIn.add(id);
  }

  const units = new Map<string, FamilyUnit>();
  const stray: GraphEdge[] = [];
  const partnerCount = new Map([...partnersOf].map(([k, v]) => [k, new Set(v)]));
  const unitFor = (parents: string[]): FamilyUnit => {
    const key = familyKey(parents);
    let u = units.get(key);
    if (!u) {
      const cards = parents.map((p) => layout.nodes.get(p)!);
      const tie = parents.length === 2 && !partnersOf.get(parents[0])?.has(parents[1]);
      if (cards.length === 2 && canJoinCouple(layout, parents[0], parents[1])) {
        const [l, r] = cards[0].x < cards[1].x ? cards : [cards[1], cards[0]];
        u = { key, parents, x: (l.x + NODE_W + r.x) / 2, y: l.y + NODE_H / 2, ring: !tie, tie, beside: true, children: [], colour: "" };
      } else {
        // someone with several partners cannot stand beside them all: the children of the further
        // one hang from that partner, who is joined to the other parent by their own line
        const count = (id: string) => partnerCount.get(id)?.size ?? 0;
        const from = cards.length === 2 && count(parents[1]) < count(parents[0]) ? cards[1] : cards[0];
        u = { key, parents, x: from.x + NODE_W / 2, y: from.y + NODE_H, ring: false, tie, beside: false, children: [], colour: "" };
      }
      units.set(key, u);
    }
    return u;
  };
  const hung: { child: string; edges: GraphEdge[] }[] = [];
  for (const [child, edges] of parentsOf) {
    const c = layout.nodes.get(child)!;
    const above = edges.filter((e) => layout.nodes.get(e.source)!.y < c.y);
    stray.push(...edges.filter((e) => !above.includes(e)));
    const byRow = new Map<number, GraphEdge[]>();
    for (const e of above) byRow.set(layout.nodes.get(e.source)!.y, [...(byRow.get(layout.nodes.get(e.source)!.y) ?? []), e]);
    for (const row of byRow.values()) {
      for (const group of parentGroups(row.map((e) => ({ source: e.source, kind: lineKind(e), e })), (a, b) => !!partnersOf.get(a)?.has(b))) {
        hung.push({ child, edges: group.map((g) => g.e) });
        if (group.length === 2) for (const [a, b] of [[0, 1], [1, 0]]) partnerCount.set(group[a].source, new Set([...(partnerCount.get(group[a].source) ?? []), group[b].source]));
      }
    }
  }
  for (const { child, edges } of hung) unitFor(edges.map((e) => e.source)).children.push({ id: child, edges });
  for (const u of units.values()) {
    u.children.sort((a, b) => layout.nodes.get(a.id)!.x - layout.nodes.get(b.id)!.x);
    u.colour = lineColour.get(u.children[0].id) ?? PATERNAL;
  }
  return { units: [...units.values()], stray, lineColour, marriedIn };
}

/** The bar of a family unit from `lo` to `hi`, hopping over each crossing with a semicircle. */
export function barPath(lo: number, hi: number, y: number, hops: readonly number[]): string {
  let d = `M${lo},${y}`;
  for (const x of hops) d += ` H${x - HOP_R} A${HOP_R},${HOP_R} 0 0 1 ${x + HOP_R},${y}`;
  return `${d} H${hi}`;
}
