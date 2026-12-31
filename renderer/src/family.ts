/** From a payload to the picture: the app's own layout, lines and routes (ADR-0048, ADR-0051 §1). */
import { familyLines } from "@app/lib/familyLines";
import { parentRouteKey, routeFamily, routeFamilyUnits } from "@app/lib/familyRoutes";
import { NODE_H, NODE_W, layoutGraph } from "@app/lib/treeLayout";
import type { GraphOut } from "@app/api/types";
import { planFilm, type FilmPlan } from "./camera";
import { FPS, MAX_SECONDS, OUTRO_SECONDS, TITLE_SECONDS } from "./timing";
import type { FamilyTreePayload } from "./types";

export const W = 1280;
/** Above the chart: the title, and how many people have appeared. Below it: the key and the family's name. */
export const HEAD = 56;
export const CHART_H = 672 - HEAD;
/** A 16-unit name is 24 pixels high at this width (36 in a 1080-line film). */
export const READING_W = (W * 16) / 24;

/** The payload as the app's chart code knows a family. */
export function toGraph(data: FamilyTreePayload): GraphOut {
  return {
    root_id: data.rootId,
    direction: data.direction,
    depth: 0,
    truncated: false,
    nodes: data.nodes.map((n) => ({
      id: n.id,
      generation: n.generation,
      hidden: n.hidden,
      partner: n.partner,
      more_family: false,
      // `order` puts brothers and sisters in order of age without a year in the payload
      person: n.person && { id: n.id, display_name: n.person.name, sex_at_birth: n.sex ?? null, birth_year: n.order ?? n.person.birthYear ?? null, profile_status: n.person.status ?? "unknown" },
    })),
    edges: data.edges.map((e) => ({ source: e.source, target: e.target, type: e.type ?? "biological_parent", lineage: e.lineage ?? null })),
    unions: data.unions.map((u, i) => ({ id: `u${i}`, a: u.a, b: u.b, type: u.type ?? "spouse", start_year: u.startYear ?? null })),
  } as unknown as GraphOut;
}

/** The way from the younger to the elder person of the closing relationship, along the lines that are drawn. */
export function kinRoute({ layout, routes, unitRoutes }: ReturnType<typeof drawFamily>, path: readonly string[]): { x: number; y: number }[] {
  const middle = (id: string) => ({ x: layout.nodes.get(id)!.x + NODE_W / 2, y: layout.nodes.get(id)!.y + NODE_H / 2 });
  const out = [middle(path[0])];
  path.slice(1).forEach((parent, i) => {
    const child = path[i];
    let bar = unitRoutes.paths.find((p) => p.unit.parents.includes(parent) && p.drops.some((d) => d.child.id === child));
    if (bar) {
      const { unit } = bar;
      const drop = bar.drops.find((d) => d.child.id === child)!.route.points;
      out.push(drop[drop.length - 1], drop[0]);
      while (bar) {
        // a line that passes a row on its way has a bar at each row
        const [from, to]: { x: number; y: number }[] = bar.trunk.points;
        out.push(to, from);
        bar = from.y === unit.y ? undefined : unitRoutes.paths.find((p) => p.unit === unit && p.bar.points[0].y === from.y);
      }
    } else {
      const edge = layout.edges.find((e) => e.source === parent && e.target === child);
      const points = edge && routes.parents.get(parentRouteKey(edge))?.points;
      if (points) out.push(...[...points].reverse());
    }
    out.push(middle(parent));
  });
  return out;
}

export function drawFamily(data: FamilyTreePayload) {
  const layout = layoutGraph(toGraph(data));
  const lines = familyLines(layout);
  const routes = routeFamily(layout);
  const unitRoutes = routeFamilyUnits(layout, lines.units, routes.parents);
  const single = [...lines.stray, ...unitRoutes.fallback].map((e) => ({ edge: e, key: parentRouteKey(e), route: routes.parents.get(parentRouteKey(e)) }));
  return { layout, lines, routes, unitRoutes, single };
}

export const planFamily = (drawn: ReturnType<typeof drawFamily>, kin?: readonly string[]): FilmPlan =>
  planFilm(drawn.layout, drawn.lines, { kin, aspect: W / CHART_H, reading: READING_W, budget: MAX_SECONDS - TITLE_SECONDS - OUTRO_SECONDS });

/** For the film's description outside the picture: the poster's frame and honest counts. */
export function summarise(plan: FilmPlan, titleFrames: number) {
  const whole = plan.still || READING_W / plan.overview.w > 0.5;
  const fullest = plan.stops.reduce((a, b) => (b.names.length > a.names.length ? b : a));
  return {
    posterFrame: titleFrames + (whole || plan.kin ? plan.frames - FPS : fullest.leave - 4),
    notes: { people_named: plan.named.size, people_summarised: plan.summarised, camera_stops: plan.stops.length },
  };
}
