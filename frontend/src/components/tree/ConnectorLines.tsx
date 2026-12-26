import { Fragment } from "react";
import { textWidth } from "../../lib/cardText";
import { HOP_R, MARRIAGE, MARRIED_IN_STROKE, barPath, canJoinCouple, type FamilyLines } from "../../lib/familyLines";
import { TIE, unionRouteKey, type FamilyRoute, type routeFamily, type routeFamilyUnits } from "../../lib/familyRoutes";
import { NODE_H, NODE_W, type Layout } from "../../lib/treeLayout";

/** A ring is drawn between partners only where there is room for it. */
const RING_MIN_GAP = 30;
const SLOT = "#b9ab97";

export const lineageDash = (lineage?: string | null, type?: string) =>
  type === "adoptive_parent" || lineage === "legal" ? "6 4" : type === "step_parent" || type === "foster_parent" || lineage === "social" ? "2 4" : lineage === "ritual" ? "8 3 2 3" : undefined;

/** How much of each line is drawn, from 0 to 1, while a film grows the family (ADR-0055 §1). */
export interface LineGrowth {
  /** The line down from the parents of a unit. */
  trunk: (unit: string) => number;
  /** From there along the bar and down to one child. */
  child: (unit: string, child: string) => number;
  /** The line between two partners. */
  couple: (a: string, b: string) => number;
}

/** The first part of a line, `t` of its length. */
export function partOf(points: readonly { x: number; y: number }[], t: number): string {
  const long = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = t * long.reduce((a, b) => a + b, 0);
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < long.length && left > 0; i++) {
    const k = long[i] ? Math.min(1, left / long[i]) : 1;
    d += ` L${points[i].x + (points[i + 1].x - points[i].x) * k},${points[i].y + (points[i + 1].y - points[i].y) * k}`;
    left -= long[i];
  }
  return d;
}

export interface ConnectorsProps {
  layout: Layout;
  lines: FamilyLines;
  routes: ReturnType<typeof routeFamily>;
  unitRoutes: ReturnType<typeof routeFamilyUnits>;
  detailed?: boolean;
  onScreen?: (x: number, y: number, w: number, h: number) => boolean;
  /** An empty place ("Add mother"), joined by a faint dashed line. */
  placeholder?: (id: string) => boolean;
  /** How much narrower the drawing is shown than it is laid out: rings and words undo it. */
  squeeze?: number;
  /** Letters of the marriage year, in drawing units: larger where the chart is shown smaller. */
  yearSize?: number;
}

/**
 * The lines of a family chart, the same in every view and in the films the server makes (ADR-0037,
 * ADR-0048, ADR-0051): one shared line from two parents to their children, a double line with a ring
 * only for a recorded marriage, and a single plain line between two parents who have none recorded.
 *
 * The film renderer imports this file. It may use React and the files it already imports, nothing else.
 */
export function ConnectorLines({
  layout,
  lines,
  routes,
  unitRoutes,
  detailed = true,
  onScreen = () => true,
  placeholder = () => false,
  squeeze = 1,
  yearSize = 10.5,
  married,
  thick = 1,
  paper = "#fffdf8",
  tint = (colour) => colour,
  growth,
}: ConnectorsProps & {
  growth?: LineGrowth;
  /** "Married 1950", in the reader's language. */
  married: (year: string) => string;
  /** Wider lines, for a chart shown so small that they would vanish. */
  thick?: number;
  /** What the double line is drawn on. */
  paper?: string;
  /** Lets a dark film use its own shade of each family's colour. */
  tint?: (colour: string) => string;
}) {
  const visible = (rs: readonly FamilyRoute[]) => {
    const xs = rs.flatMap((r) => r.points.map((p) => p.x)), ys = rs.flatMap((r) => r.points.map((p) => p.y));
    const x = Math.min(...xs), y = Math.min(...ys);
    return onScreen(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
  };
  const pairs = new Map<string, { primary: string; years: number[] }>();
  for (const c of layout.couples) {
    const pair = JSON.stringify([c.a, c.b].sort());
    const entry = pairs.get(pair) ?? { primary: unionRouteKey(c), years: [] };
    if (unionRouteKey(c) < entry.primary) entry.primary = unionRouteKey(c);
    if (c.start_year != null && !entry.years.includes(c.start_year)) entry.years.push(c.start_year);
    entry.years.sort((a, b) => a - b);
    pairs.set(pair, entry);
  }
  /** The line between two people; a bend when a card was moved by hand to another height. */
  const between = (a: string, b: string, key: string): FamilyRoute | undefined => {
    const [l, r] = [layout.nodes.get(a)!, layout.nodes.get(b)!].sort((p, q) => p.x - q.x);
    if (l.y === r.y || layout.groups) return routes.unions.get(key);
    const from = { x: l.x + NODE_W, y: l.y + NODE_H / 2 }, to = { x: r.x, y: r.y + NODE_H / 2 };
    const mx = (from.x + to.x) / 2;
    return { points: [from, to], d: `M${from.x},${from.y} C${mx},${from.y} ${mx},${to.y} ${to.x},${to.y}` };
  };
  const colourOf = new Map(lines.units.map((u) => [[...u.parents].sort().join("|"), u.colour]));

  return (
    <g aria-hidden>
      {unitRoutes.paths
        .filter((p) => visible([p.trunk, p.bar, ...p.drops.map((d) => d.route)]))
        .map(({ key, unit, trunk, bar, drops, hops, through }) => {
          const empty = unit.children.every((c) => placeholder(c.id)) || unit.parents.every(placeholder);
          const down = growth ? growth.trunk(unit.key) : 1;
          if (down <= 0) return null;
          const grown = (id: string) => (growth ? growth.child(unit.key, id) : 1);
          let along = bar.d;
          if (growth) {
            // the bar reaches out from the parents' line to each child whose turn has come
            const from = trunk.points[trunk.points.length - 1].x, y = bar.points[0].y;
            const reach = drops.map(({ child, route }) => from + (route.points[0].x - from) * Math.min(1, grown(child.id) * 2));
            if (through !== null) reach.push(from + (through - from) * Math.min(1, 2 * Math.max(...unit.children.map((c) => grown(c.id)))));
            const lo = Math.min(from, ...reach), hi = Math.max(from, ...reach);
            along = barPath(lo, hi, y, hops.filter((x) => x - HOP_R >= lo && x + HOP_R <= hi));
          }
          return (
            <g key={key} data-unit={unit.key} fill="none" stroke={empty ? SLOT : tint(unit.colour)} strokeWidth={2 * thick} strokeDasharray={empty ? "4 4" : undefined}>
              <path data-trunk d={down < 1 ? partOf(trunk.points, down) : trunk.d} />
              <path data-bar d={along} data-hops={hops.length || undefined} />
              {drops.filter(({ child }) => grown(child.id) > 0.5).map(({ child, route }) => (
                <path key={child.id} data-drop={child.id} d={grown(child.id) < 1 ? partOf(route.points, grown(child.id) * 2 - 1) : route.d} {...(placeholder(child.id) ? { stroke: SLOT, strokeDasharray: "4 4" } : empty ? {} : { strokeDasharray: lineageDash(child.edges[0].lineage, child.edges[0].type) })} />
              ))}
            </g>
          );
        })}
      {(layout.ties ?? []).map((c) => {
        const key = unionRouteKey({ ...c, type: TIE });
        const path = between(c.a, c.b, key);
        const t = growth ? growth.couple(c.a, c.b) : 1;
        if (!path || t <= 0 || !visible([path])) return null;
        const slot = placeholder(c.a) || placeholder(c.b);
        return <path key={key} data-tie d={t < 1 ? partOf(path.points, t) : path.d} fill="none" stroke={slot ? SLOT : tint(colourOf.get([c.a, c.b].sort().join("|")) ?? MARRIED_IN_STROKE)} strokeWidth={2 * thick} strokeDasharray={slot ? "4 4" : undefined} />;
      })}
      {layout.couples.map((c) => {
        const key = unionRouteKey(c);
        const path = between(c.a, c.b, key);
        const t = growth ? growth.couple(c.a, c.b) : 1;
        if (!path || t <= 0 || !visible([path])) return null;
        const d = t < 1 ? partOf(path.points, t) : path.d;
        const [left, right] = [layout.nodes.get(c.a)!, layout.nodes.get(c.b)!].sort((a, b) => a.x - b.x);
        const y = left.y + NODE_H / 2;
        const mx = (left.x + NODE_W + right.x) / 2;
        const dash = c.type === "divorced_spouse" || c.type === "separated_spouse" ? "4 3" : undefined;
        const pair = pairs.get(JSON.stringify([c.a, c.b].sort()))!;
        const ring = pair.primary === key && canJoinCouple(layout, c.a, c.b) && right.x - left.x - NODE_W >= RING_MIN_GAP;
        // between two close cards there is room for the year alone; two weddings are written above the cards
        const gap = (right.x - left.x - NODE_W) * squeeze;
        const years = pair.years.join(", ");
        const full = years && married(years);
        const written = pair.years.length > 1 || textWidth(full, yearSize) <= gap ? full : textWidth(years, yearSize) <= gap ? years : "";
        return (
          <g key={key} data-couple>
            <path d={d} fill="none" stroke={tint(MARRIAGE)} strokeWidth={6 * thick} strokeDasharray={dash} />
            <path d={d} fill="none" stroke={paper} strokeWidth={2.5 * thick} />
            {ring && t >= 1 && (
              <Fragment>
                {written && detailed && (
                  <text data-married {...(squeeze === 1 ? { x: mx, y: pair.years.length > 1 ? left.y - 8 : y - 17 } : { transform: `translate(${mx},${pair.years.length > 1 ? left.y - 8 : y - 17}) scale(${1 / squeeze},1)` })} fontSize={yearSize} textAnchor="middle" fill={tint("#7c2d12")}>
                    {written}
                  </text>
                )}
                {/* the marriage ring: two linked circles; the couple's children hang from it */}
                <g data-ring transform={`translate(${mx},${y})${squeeze === 1 ? "" : ` scale(${1 / squeeze},1)`}`} fill="none" stroke={tint(MARRIAGE)} strokeWidth={1.6} strokeDasharray={dash && "3 2"}>
                  <circle r={11} fill={paper === "#fffdf8" ? "#fff" : paper} strokeWidth={2} />
                  <circle cx={-3.2} r={4.6} />
                  <circle cx={3.2} r={4.6} />
                </g>
              </Fragment>
            )}
          </g>
        );
      })}
    </g>
  );
}
