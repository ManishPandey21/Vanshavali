/** From a payload to the picture: the app's own layout, lines and routes (ADR-0048, ADR-0051 §1). */
import { familyLines } from "@app/lib/familyLines";
import { parentRouteKey, routeFamily, routeFamilyUnits } from "@app/lib/familyRoutes";
import { layoutGraph } from "@app/lib/treeLayout";
import type { GraphOut } from "@app/api/types";
import { planFilm, type FilmPlan } from "./camera";
import { FPS, MAX_SECONDS, OUTRO_SECONDS, TITLE_SECONDS } from "./timing";
import type { FamilyTreePayload } from "./types";

export const W = 1280;
/** The chart ends above the strip with the key and the family's name. */
export const CHART_H = 672;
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

export function drawFamily(data: FamilyTreePayload) {
  const layout = layoutGraph(toGraph(data));
  const lines = familyLines(layout);
  const routes = routeFamily(layout);
  const unitRoutes = routeFamilyUnits(layout, lines.units, routes.parents);
  const single = [...lines.stray, ...unitRoutes.fallback].map((e) => ({ edge: e, key: parentRouteKey(e), route: routes.parents.get(parentRouteKey(e)) }));
  return { layout, lines, routes, unitRoutes, single };
}

export const planFamily = (drawn: ReturnType<typeof drawFamily>): FilmPlan =>
  planFilm(drawn.layout, drawn.lines, { aspect: W / CHART_H, reading: READING_W, budget: MAX_SECONDS - TITLE_SECONDS - OUTRO_SECONDS });

/** For the film's description outside the picture: the poster's frame and honest counts. */
export function summarise(plan: FilmPlan, titleFrames: number) {
  const overview = plan.still || READING_W / plan.overview.w > 0.55;
  return {
    posterFrame: titleFrames + (overview ? plan.frames - FPS : plan.stops[0].leave - 4),
    notes: { people_named: plan.named.size, people_summarised: plan.summarised, camera_stops: plan.stops.length },
  };
}
