/**
 * Where the camera looks while a family tree is shown (ADR-0051 §3). Pure: the same family always
 * gives the same film, and nothing here is decided per frame.
 */
import type { FamilyLines } from "@app/lib/familyLines";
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
  /** People whose names are read here for the first time. */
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
  /** Frame at which each person's name appears; missing = not named. */
  named: Map<string, number>;
  /** People who are in the closing picture only. */
  summarised: number;
  /** The whole family can be read at once, so the camera hardly moves. */
  still: boolean;
}

export interface PlanOptions {
  aspect: number;
  /** Width at which a name is at least 24 px high in a 1280-pixel picture. */
  reading: number;
  /** Longest film after the title, in seconds. */
  budget: number;
}

const MARGIN = 44;
const OPENING = 0.5;
const HOLD = 1.2;
const PER_NAME = 0.45;
const SHORTEST_HOLD = 1.8;
const OVERVIEW_HOLD = 4;
const RHO = 1.3;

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
const travelSeconds = (a: View, b: View) => Math.min(2.4, Math.max(0.9, 0.7 + 0.45 * travel(a, b).length));

interface Shot {
  people: string[];
  view: View;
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

export function planFilm(layout: Layout, lines: FamilyLines, { aspect, reading, budget }: PlanOptions): FilmPlan {
  const at = (id: string) => layout.nodes.get(id)!;
  const height = reading / aspect;
  const all = [...layout.nodes.keys()];
  const overview: View = {
    x: layout.width / 2,
    y: layout.height / 2,
    w: Math.max(layout.width + 2 * MARGIN, (layout.height + 2 * MARGIN) * aspect),
  };
  const frames = (s: number) => Math.round(s * FPS);

  // Everyone fits at a size that can be read: no journey, one slow approach.
  if (overview.w <= reading * 1.02) {
    const steps = distances(layout);
    const order = [...all].sort((a, b) => (steps.get(a) ?? 1e6) - (steps.get(b) ?? 1e6) || at(a).x - at(b).x);
    const step = Math.min(0.5, 12 / all.length);
    const named = new Map(order.map((id, i) => [id, frames(OPENING + i * step)]));
    const read = frames(OPENING + all.length * PER_NAME + 2.5);
    return { stops: [{ view: overview, names: order, start: 0, arrive: 0, leave: read }], overview, overviewStart: read, overviewArrive: read, frames: read + frames(1), named, summarised: 0, still: true };
  }

  const inView = (v: View, id: string) => {
    const n = at(id), h = v.w / aspect;
    return n.x >= v.x - v.w / 2 + 6 && n.x + NODE_W <= v.x + v.w / 2 - 6 && n.y >= v.y - h / 2 + 6 && n.y + NODE_H <= v.y + h / 2 - 6;
  };
  const steps = distances(layout);
  const far = (ids: string[]) => Math.min(...ids.map((id) => steps.get(id) ?? 1e6));
  const partners = new Map<string, string[]>();
  for (const c of [...layout.couples, ...(layout.ties ?? [])]) {
    partners.set(c.a, [...(partners.get(c.a) ?? []), c.b]);
    partners.set(c.b, [...(partners.get(c.b) ?? []), c.a]);
  }
  const room = reading - 2 * MARGIN;
  /** People of one row, left to right, in pieces that fit the picture. */
  const pieces = (ids: string[]): string[][] => {
    const out: string[][] = [];
    for (const id of [...new Set(ids)].sort((a, b) => at(a).y - at(b).y || at(a).x - at(b).x)) {
      const piece = out[out.length - 1];
      if (piece && at(piece[0]).y === at(id).y && at(id).x + NODE_W - at(piece[0]).x <= room) piece.push(id);
      else out.push([id]);
    }
    return out;
  };
  const covered = new Set<string>();
  const shots: Shot[] = [];
  /** Look at `ids`, together with `also` where the picture has room for them. */
  const look = (ids: string[], also: string[] = []) => {
    for (const piece of pieces(ids.filter((id) => layout.nodes.has(id)))) {
      if (piece.every((id) => covered.has(id))) continue;
      let shown = piece;
      const span = (g: string[]) => ({ x0: Math.min(...g.map((i) => at(i).x)), x1: Math.max(...g.map((i) => at(i).x)) + NODE_W, y0: Math.min(...g.map((i) => at(i).y)), y1: Math.max(...g.map((i) => at(i).y)) + NODE_H });
      const wider = [...piece, ...also];
      const s = span(wider);
      if (s.x1 - s.x0 <= room && s.y1 - s.y0 <= height - 40) shown = wider;
      const b = span(shown);
      // the line above a row of children stays in the picture even when their parents do not fit
      const up = shown === piece && also.length ? 46 : 0;
      const view = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 - up, w: reading };
      const people = all.filter((id) => !covered.has(id) && inView(view, id));
      people.forEach((id) => covered.add(id));
      shots.push({ people, view, distance: far(piece) });
    }
  };

  // One branch after another, from the starting person outwards.
  const of = (id: string, role: "parent" | "child") => lines.units.filter((u) => (role === "parent" ? u.parents.includes(id) : u.children.some((c) => c.id === id)));
  const done = new Set<string>(), visited = new Set<string>();
  const stack: string[] = [layout.rootId];
  if (layout.nodes.has(layout.rootId)) look([layout.rootId, ...(partners.get(layout.rootId) ?? [])]);
  while (stack.length) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const onward: string[] = [];
    for (const u of [...of(id, "child"), ...of(id, "parent")]) {
      if (done.has(u.key)) continue;
      done.add(u.key);
      const children = u.children.map((c) => c.id);
      if (u.parents.includes(id)) {
        look(children.flatMap((c) => [c, ...(partners.get(c) ?? [])]), u.parents);
        onward.push(...children);
      } else {
        look(u.parents, children);
        onward.push(...u.parents);
      }
    }
    stack.push(...onward.sort((a, b) => at(b).x - at(a).x));
  }
  look(all);

  // Too long: the closest relatives keep their stop, in the same order of travel.
  const hold = (s: Shot) => Math.max(SHORTEST_HOLD, HOLD + PER_NAME * s.people.length);
  const length = (chosen: Shot[]) => OPENING + chosen.reduce((sum, s, i) => sum + hold(s) + (i ? travelSeconds(chosen[i - 1].view, s.view) : 0), 0) + 2.4 + OVERVIEW_HOLD;
  let chosen = shots;
  if (length(shots) > budget) {
    const near = shots.map((s, i) => ({ s, i })).sort((a, b) => a.s.distance - b.s.distance || a.i - b.i);
    let lo = 1, hi = near.length;
    const first = (n: number) => near.slice(0, n).sort((a, b) => a.i - b.i).map((e) => e.s);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (length(first(mid)) <= budget) lo = mid;
      else hi = mid - 1;
    }
    chosen = first(lo);
  }

  const named = new Map<string, number>();
  let t = frames(OPENING);
  const stops = chosen.map((s, i): Stop => {
    const start = i ? t : 0;
    const arrive = i ? t + frames(travelSeconds(chosen[i - 1].view, s.view)) : t;
    s.people.forEach((id, k) => named.set(id, arrive - 6 + k * 4));
    t = arrive + frames(hold(s));
    return { view: s.view, names: s.people, start, arrive, leave: t };
  });
  const overviewArrive = t + frames(travelSeconds(chosen[chosen.length - 1].view, overview));
  return { stops, overview, overviewStart: t, overviewArrive, frames: overviewArrive + frames(OVERVIEW_HOLD), named, summarised: all.length - named.size, still: false };
}

/** What the camera sees `frame` frames after the title. */
export function viewAt(plan: FilmPlan, frame: number): View {
  if (plan.still) {
    const t = Math.min(1, Math.max(0, frame / plan.frames));
    return { ...plan.overview, w: plan.overview.w * (1.06 - 0.06 * ease(t)) };
  }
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
