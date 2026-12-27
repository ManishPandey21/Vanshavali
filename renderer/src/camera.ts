/**
 * Where the camera looks while a family tree is shown (ADR-0051 §3). Pure: the same family always
 * gives the same film, and nothing here is decided per frame.
 */
import type { FamilyLines, FamilyUnit } from "@app/lib/familyLines";
import { NODE_H, NODE_W, type Layout } from "@app/lib/treeLayout";

export const FPS = 30;
/** What is seen: the middle of the picture and its width, in the units of the layout. */
export interface View {
  x: number;
  y: number;
  w: number;
}
export interface Stop {
  view: View;
  /** People who appear here. */
  names: string[];
  /** Frames after the title: when the camera starts towards this stop, arrives, and leaves. */
  start: number;
  arrive: number;
  leave: number;
}
export interface FilmPlan {
  stops: Stop[];
  overview: View;
  overviewStart: number;
  overviewArrive: number;
  /** Frames from the end of the title to the end of the film. */
  frames: number;
  /** Frame at which each person appears. */
  born: Map<string, number>;
  /** People told one by one, close enough to read. */
  named: Set<string>;
  /** Frame at which the line down from a unit's parents starts, and the line to each child (`unit|child`). */
  trunk: Map<string, number>;
  child: Map<string, number>;
  /** People who are in the closing picture only. */
  summarised: number;
  /** The whole family can be read at once, so the camera hardly moves. */
  still: boolean;
  /** The relationship the film ends on: when the camera leaves for it and rests on it. */
  kin: { view: View; start: number; arrive: number } | null;
}

export interface PlanOptions {
  aspect: number;
  /** Width at which a name is at least 24 px high in a 1280-pixel picture. */
  reading: number;
  /** Longest film after the title, in seconds. */
  budget: number;
  /** The people of the closing relationship, if there is one. */
  kin?: readonly string[];
}

/** Frames a card, a marriage line, the line down and the line to a child take to be drawn. */
export const DRAW = { card: 12, couple: 10, trunk: 9, child: 14 } as const;

const MARGIN = 36;
const OPENING = 0.4;
const HOLD = 1.2;
const PER_NAME = 0.45;
const OVERVIEW_HOLD = 4;
const KIN_HOLD = 5;
const RHO = 1.3;
/** Names may be this much smaller than at the reading width to show more of the family (20 px). */
const WIDEST = 1.2;
/** The foot of the closing picture that the caption needs. */
const CAPTION = 0.16;

/** One smooth path between two views that zooms out only as far as the distance asks for
 * (J. van Wijk and W. Nuij, "Smooth and efficient zooming and panning", 2003). */
export function travel(a: View, b: View): { length: number; at: (t: number) => View } {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const d = Math.sqrt(d2);
  if (d < 1e-3) {
    const k = Math.log(b.w / a.w);
    return { length: Math.abs(k) / RHO, at: (t) => ({ x: a.x + t * dx, y: a.y + t * dy, w: a.w * Math.exp(k * t) }) };
  }
  const r2 = RHO * RHO, r4 = r2 * r2;
  const b0 = (b.w * b.w - a.w * a.w + r4 * d2) / (2 * a.w * r2 * d);
  const b1 = (b.w * b.w - a.w * a.w - r4 * d2) / (2 * b.w * r2 * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const length = (r1 - r0) / RHO;
  return {
    length,
    at: (t) => {
      const s = t * length;
      const u = (a.w / (r2 * d)) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0));
      return { x: a.x + u * dx, y: a.y + u * dy, w: (a.w * Math.cosh(r0)) / Math.cosh(RHO * s + r0) };
    },
  };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const travelSeconds = (a: View, b: View) => {
  const { length } = travel(a, b);
  return length < 0.02 ? 0.1 : Math.min(2.4, Math.max(0.8, 0.6 + 0.45 * length));
};

interface Shot {
  /** The family told here, or nothing for people without one. */
  unit: FamilyUnit | null;
  parents: string[];
  /** Children, and those who married them. */
  row: string[];
  /** Steps from the starting person to the nearest one here. */
  distance: number;
}

/** Steps along recorded lines from the starting person. */
function distances(layout: Layout): Map<string, number> {
  const next = new Map<string, string[]>();
  const join = (a: string, b: string) => {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  };
  for (const e of layout.edges) join(e.source, e.target);
  for (const c of [...layout.couples, ...(layout.ties ?? [])]) join(c.a, c.b);
  const out = new Map<string, number>(layout.nodes.has(layout.rootId) ? [[layout.rootId, 0]] : []);
  const queue = [...out.keys()];
  for (let i = 0; i < queue.length; i++)
    for (const n of next.get(queue[i]) ?? [])
      if (!out.has(n)) {
        out.set(n, out.get(queue[i])! + 1);
        queue.push(n);
      }
  return out;
}

/** The families in the order they are told: the oldest of the starting person's own line first, and a
 * parent's own family before the family they start (ADR-0055 §1). */
function story(layout: Layout, lines: FamilyLines): FamilyUnit[] {
  const at = (id: string) => layout.nodes.get(id)!;
  const bornIn = new Map<string, FamilyUnit[]>(), starts = new Map<string, FamilyUnit[]>();
  const add = (m: Map<string, FamilyUnit[]>, id: string, u: FamilyUnit) => m.set(id, [...(m.get(id) ?? []), u]);
  for (const u of lines.units) {
    u.children.forEach((c) => add(bornIn, c.id, u));
    u.parents.forEach((p) => add(starts, p, u));
  }
  const own = lines.lineColour.get(layout.rootId);
  const top = (u: FamilyUnit) => Math.min(...u.parents.map((p) => at(p).y));
  const other = (u: FamilyUnit) => (u.parents.some((p) => lines.lineColour.get(p) === own) ? 0 : 1);
  const left = (u: FamilyUnit) => Math.min(...u.parents.map((p) => at(p).x));
  const told = new Set<FamilyUnit>();
  const out: FamilyUnit[] = [];
  const tell = (u: FamilyUnit) => {
    if (told.has(u)) return; // also ends a loop in a contradictory record
    told.add(u);
    for (const p of [...u.parents].sort((a, b) => at(a).x - at(b).x)) bornIn.get(p)?.forEach(tell);
    out.push(u);
    for (const c of [...u.children].sort((a, b) => at(a.id).x - at(b.id).x)) starts.get(c.id)?.forEach(tell);
  };
  [...lines.units].sort((a, b) => top(a) - top(b) || other(a) - other(b) || left(a) - left(b)).forEach(tell);
  return out;
}

export function planFilm(layout: Layout, lines: FamilyLines, { aspect, reading, budget, kin }: PlanOptions): FilmPlan {
  const at = (id: string) => layout.nodes.get(id)!;
  const all = [...layout.nodes.keys()];
  const frames = (s: number) => Math.round(s * FPS);
  type Box = { x0: number; x1: number; y0: number; y1: number };
  const span = (ids: Iterable<string>): Box => {
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const id of ids) {
      const n = at(id);
      b.x0 = Math.min(b.x0, n.x);
      b.x1 = Math.max(b.x1, n.x + NODE_W);
      b.y0 = Math.min(b.y0, n.y);
      b.y1 = Math.max(b.y1, n.y + NODE_H);
    }
    return b;
  };
  /** The view that shows a whole box, with the foot of the picture free where a caption stands. */
  const fit = (b: Box, least: number, caption = false): View => {
    const w = Math.max(least, b.x1 - b.x0 + 2 * MARGIN, ((b.y1 - b.y0 + 2 * MARGIN) * aspect) / (caption ? 1 - CAPTION : 1));
    const h = w / aspect;
    const y = (b.y0 + b.y1) / 2;
    return { x: (b.x0 + b.x1) / 2, y: caption ? Math.max(y, b.y1 + MARGIN / 2 + CAPTION * h - h / 2) : y, w };
  };
  const ends = kin?.length && kin.every((id) => layout.nodes.has(id)) ? kin : null;
  // the closing picture is also where the relationship is shown, unless its names would be too small there
  const plain = fit(span(all), 0);
  const together = fit(span(all), 0, !!ends);
  const overview = together.w <= reading * 1.9 ? together : plain;
  const still = overview.w <= reading * WIDEST;
  const room = reading - 2 * MARGIN, height = reading / aspect;

  const steps = distances(layout);
  const partners = new Map<string, string[]>();
  for (const c of [...layout.couples, ...(layout.ties ?? [])]) {
    partners.set(c.a, [...(partners.get(c.a) ?? []), c.b]);
    partners.set(c.b, [...(partners.get(c.b) ?? []), c.a]);
  }
  const hasParents = new Set(lines.units.flatMap((u) => u.children.map((c) => c.id)));
  const byPlace = (a: string, b: string) => at(a).y - at(b).y || at(a).x - at(b).x;
  /** People of one row, left to right, in pieces that fit the picture. */
  const pieces = (ids: string[]): string[][] => {
    const out: string[][] = [];
    for (const id of [...new Set(ids)].sort(byPlace)) {
      const piece = out[out.length - 1];
      if (piece && at(piece[0]).y === at(id).y && at(id).x + NODE_W - at(piece[0]).x <= room) piece.push(id);
      else out.push([id]);
    }
    return out;
  };
  const fits = (ids: string[]) => {
    const b = span(ids);
    return still || (b.x1 - b.x0 <= room && b.y1 - b.y0 <= height - 40);
  };

  const shots: Shot[] = [];
  const told = new Set<string>();
  const shoot = (unit: FamilyUnit | null, parents: string[], row: string[]) => {
    const who = [...parents, ...row];
    if (who.every((id) => told.has(id))) return;
    who.forEach((id) => told.add(id));
    shots.push({ unit, parents, row, distance: Math.min(...who.map((id) => steps.get(id) ?? 1e6)) });
  };
  for (const u of story(layout, lines)) {
    // someone who married in and has no parents here comes with their husband or wife
    const row = u.children.flatMap(({ id }) => [id, ...(partners.get(id) ?? []).filter((p) => !hasParents.has(p))]);
    const rows = still ? [[...new Set(row)]] : pieces(row);
    if (u.parents.some((p) => !told.has(p)) && !fits([...u.parents, ...rows[0]])) pieces(u.parents).forEach((p) => shoot(u, p, []));
    for (const r of rows) shoot(u, fits([...u.parents, ...r]) ? u.parents : [], r);
  }
  // couples without children here, and people whose records lead nowhere
  for (const id of [...all].sort(byPlace)) {
    if (told.has(id)) continue;
    for (const p of pieces([id, ...(partners.get(id) ?? [])])) shoot(null, p, []);
  }

  /** A place from which a whole box is seen, with few other cards cut and many of them whole. */
  const place = (b: Box, grown: Iterable<string>, caption = false): View => {
    const cards = [...grown].map(at).filter((n) => n.x < b.x1 + reading && n.x + NODE_W > b.x0 - reading && n.y < b.y1 + reading && n.y + NODE_H > b.y0 - reading);
    let best = { view: fit(b, reading, caption), cost: Infinity };
    for (const w of [reading, reading * 1.1, reading * WIDEST].map((w) => Math.max(w, best.view.w))) {
      const h = w / aspect;
      const mid = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1 + (caption ? CAPTION * h : 0)) / 2 };
      const free = [Math.max(0, (w - (b.x1 - b.x0)) / 2 - 12), Math.max(0, (h * (caption ? 1 - CAPTION : 1) - (b.y1 - b.y0)) / 2 - 10)];
      for (let i = -4; i <= 4; i++)
        for (let j = -4; j <= 4; j++) {
          const view = { x: mid.x + (i / 4) * free[0], y: mid.y + (j / 4) * free[1], w };
          let cost = (Math.abs(i) + Math.abs(j)) * 0.04 + (w / reading - 1) * 2;
          for (const n of cards) {
            const dx = Math.min(view.x + w / 2, n.x + NODE_W) - Math.max(view.x - w / 2, n.x);
            const dy = Math.min(view.y + h / 2, n.y + NODE_H) - Math.max(view.y - h / 2, n.y);
            if (dx > 0 && dy > 0) cost += dx < NODE_W || dy < NODE_H ? 1 : -0.3;
          }
          if (cost < best.cost) best = { view, cost };
        }
    }
    return best.view;
  };
  /** All that has grown, or else the family being told. */
  const look = (shot: Shot, grown: ReadonlySet<string>): View => {
    if (still) return overview;
    const whole = fit(span(grown), reading);
    if (whole.w <= reading * WIDEST) return whole;
    const b = span([...shot.parents, ...shot.row]);
    // the line above a row of children stays in the picture even when their parents do not fit
    if (shot.unit && !shot.parents.length) b.y0 -= 60;
    return place(b, grown);
  };

  const schedule = (chosen: Shot[]) => {
    const born = new Map<string, number>(), trunk = new Map<string, number>(), child = new Map<string, number>();
    const grown = new Set<string>();
    const stops: Stop[] = [];
    let t = frames(OPENING);
    const joined = (parents: readonly string[]) => Math.max(...parents.map((p) => born.get(p)!)) + DRAW.card + (parents.length > 1 ? DRAW.couple : 0);
    for (const shot of chosen) {
      const fresh = [...shot.parents, ...shot.row].filter((id) => !grown.has(id));
      fresh.forEach((id) => grown.add(id));
      const view = look(shot, grown);
      const start = stops.length ? t : 0;
      const arrive = stops.length && !still ? t + frames(travelSeconds(stops[stops.length - 1].view, view)) : t;
      let now = arrive - (stops.length && !still ? 8 : 0);
      for (const p of [...shot.parents].sort(byPlace))
        if (!born.has(p)) {
          born.set(p, now);
          now += DRAW.card;
        }
      const u = shot.unit;
      const kids = u ? shot.row.filter((id) => u.children.some((c) => c.id === id)) : [];
      if (u && kids.length && u.parents.every((p) => born.has(p))) {
        if (!trunk.has(u.key)) trunk.set(u.key, Math.max(now - DRAW.card, joined(u.parents)));
        now = Math.max(now, trunk.get(u.key)! + DRAW.trunk);
      }
      const apart = Math.min(10, 75 / Math.max(1, shot.row.length));
      kids.sort(byPlace).forEach((id, i) => {
        const line = now + Math.round(i * apart);
        if (trunk.has(u!.key)) child.set(`${u!.key}|${id}`, line);
        if (!born.has(id)) born.set(id, line + DRAW.child - 2);
      });
      now = Math.max(now, ...kids.map((id) => born.get(id)! + 6));
      for (const id of shot.row)
        if (!born.has(id)) {
          born.set(id, now);
          now += Math.max(4, Math.round(apart));
        }
      const done = Math.max(now, ...fresh.map((id) => born.get(id)! + DRAW.card)) + DRAW.couple;
      t = Math.max(done + frames(0.5), arrive + frames(HOLD + PER_NAME * fresh.length));
      stops.push({ view, names: fresh, start, arrive, leave: t });
    }
    const named = new Set(born.keys());
    const rest = all.filter((id) => !born.has(id));
    const rows = [...new Set(rest.map((id) => at(id).y))].sort((a, b) => a - b);
    const overviewArrive = still ? t : t + frames(travelSeconds(stops[stops.length - 1].view, overview));
    // everyone else arrives with their generation while the whole family comes into view
    const pace = Math.min(15, 120 / Math.max(1, rows.length));
    const begin = t + Math.round((overviewArrive - t) / 2);
    for (const id of rest) born.set(id, begin + Math.round(rows.indexOf(at(id).y) * pace));
    for (const u of lines.units) {
      const ready = joined(u.parents);
      if (!trunk.has(u.key)) trunk.set(u.key, ready);
      for (const c of u.children) {
        const key = `${u.key}|${c.id}`;
        if (!child.has(key)) child.set(key, Math.max(trunk.get(u.key)! + DRAW.trunk, born.get(c.id)! - DRAW.child));
      }
    }
    const settled = Math.max(overviewArrive, ...[...child.values()].map((f) => f + DRAW.child), ...rest.map((id) => born.get(id)! + DRAW.card));
    let end: FilmPlan["kin"] = null;
    let total = settled + frames(OVERVIEW_HOLD);
    if (ends) {
      // names that would be too small in the whole picture are looked at from nearer
      const view = overview === together ? overview : place(span(ends), all, true);
      const start = settled + frames(view === overview ? 0.8 : 2.5);
      const arrive = view === overview ? start : start + frames(travelSeconds(overview, view));
      end = { view, start, arrive };
      total = arrive + frames(KIN_HOLD);
    }
    return { stops, overview, overviewStart: t, overviewArrive, frames: total, born, named, trunk, child, summarised: rest.length, still, kin: end };
  };

  // Too long: the closest relatives keep their stop, in the same order of telling.
  const whole = schedule(shots);
  const most = budget * FPS;
  if (whole.frames <= most) return whole;
  const near = shots.map((s, i) => ({ s, i })).sort((a, b) => a.s.distance - b.s.distance || a.i - b.i);
  const first = (n: number) => schedule(near.slice(0, n).sort((a, b) => a.i - b.i).map((e) => e.s));
  let lo = 1, hi = near.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (first(mid).frames <= most) lo = mid;
    else hi = mid - 1;
  }
  return first(lo);
}

/** What the camera sees `frame` frames after the title. */
export function viewAt(plan: FilmPlan, frame: number): View {
  if (plan.still) {
    const t = Math.min(1, Math.max(0, frame / plan.frames));
    return { ...plan.overview, w: plan.overview.w * (1.05 - 0.05 * ease(t)) };
  }
  if (plan.kin && frame >= plan.kin.start && plan.kin.view !== plan.overview)
    return travel(plan.overview, plan.kin.view).at(ease(Math.min(1, (frame - plan.kin.start) / Math.max(1, plan.kin.arrive - plan.kin.start))));
  if (frame >= plan.overviewStart) {
    const from = plan.stops[plan.stops.length - 1].view;
    return travel(from, plan.overview).at(ease(Math.min(1, (frame - plan.overviewStart) / (plan.overviewArrive - plan.overviewStart))));
  }
  const i = plan.stops.findIndex((s) => frame < s.leave);
  const stop = plan.stops[Math.max(0, i)];
  if (i <= 0) {
    const t = ease(Math.min(1, Math.max(0, frame / Math.max(1, stop.arrive))));
    return { ...stop.view, w: stop.view.w * (1.12 - 0.12 * t) };
  }
  if (frame >= stop.arrive) return stop.view;
  return travel(plan.stops[i - 1].view, stop.view).at(ease((frame - stop.start) / (stop.arrive - stop.start)));
}
