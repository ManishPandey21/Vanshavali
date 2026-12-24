/**
 * State outlines, coast and rivers under the tile-free map (ADR-0047).
 *
 * The outline is bundled with the app and loaded only when a map is drawn: no request leaves the
 * app, so nobody learns which places a family looks at. India's external boundary is the one the
 * Survey of India depicts; `scripts/build-family-map.mjs` rebuilds the data and checks that.
 */
import type { Bounds, LatLng } from "./geo";

/** [longitude, latitude] */
type Position = [number, number];
export type Line = Position[];

export interface Shape {
  key: string;
  bounds: Bounds;
  /** Rings of a polygon (holes included, even-odd) or parts of a line. */
  lines: Line[];
}

export interface Outline {
  land: Shape[];
  states: (Shape & { label: LatLng })[];
  borders: Shape[];
  /** India's external boundary, coast included. */
  india: Shape[];
  rivers: Shape[];
}

interface Geometry {
  type: string;
  arcs?: unknown;
  coordinates?: unknown;
  properties?: Record<string, string>;
}
export interface Topology {
  transform: { scale: number[]; translate: number[] };
  arcs: number[][][];
  objects: Record<string, { geometries: Geometry[] }>;
}

function lineBounds(lines: Line[]): Bounds {
  const b = { minLat: Infinity, maxLat: -Infinity, minLng: Infinity, maxLng: -Infinity };
  for (const line of lines)
    for (const [lng, lat] of line) {
      b.minLat = Math.min(b.minLat, lat);
      b.maxLat = Math.max(b.maxLat, lat);
      b.minLng = Math.min(b.minLng, lng);
      b.maxLng = Math.max(b.maxLng, lng);
    }
  return b;
}

/** A TopoJSON object as shapes: arcs are delta-encoded and shared between neighbours. */
function decoder({ arcs, transform, objects }: Topology) {
  const { scale, translate } = transform;
  const place = (x: number, y: number): Position => [x * scale[0] + translate[0], y * scale[1] + translate[1]];
  const decoded = arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => place((x += dx), (y += dy)));
  });
  const join = (refs: number[]): Line =>
    refs.flatMap((ref, i) => {
      const arc = ref < 0 ? [...decoded[~ref]].reverse() : decoded[ref];
      return i ? arc.slice(1) : arc;
    });
  const linesOf = (g: Geometry): Line[] => {
    if (g.type === "LineString") return [join(g.arcs as number[])];
    if (g.type === "Polygon" || g.type === "MultiLineString") return (g.arcs as number[][]).map(join);
    return (g.arcs as number[][][]).flat().map(join);
  };
  return {
    shapes: (name: string): Shape[] =>
      objects[name].geometries.map((g, i) => {
        const lines = linesOf(g);
        return { key: Object.values(g.properties ?? {})[0] ?? `${name}${i}`, bounds: lineBounds(lines), lines };
      }),
    points: (name: string): Map<string, LatLng> =>
      new Map(
        objects[name].geometries.map((g) => {
          const [x, y] = g.coordinates as Position;
          const [longitude, latitude] = place(x, y);
          return [Object.values(g.properties ?? {})[0], { latitude, longitude }];
        }),
      ),
  };
}

export function decodeOutline(data: { india: Topology; land: Topology; rivers: Topology }): Outline {
  const india = decoder(data.india);
  const labels = india.points("labels");
  // one shape per landmass, so continents out of view are skipped
  const land = decoder(data.land)
    .shapes("land")
    .flatMap((s) => s.lines.map((line, i) => ({ key: `${s.key}-${i}`, bounds: lineBounds([line]), lines: [line] })));
  return {
    land,
    states: india.shapes("states").map((s) => ({ ...s, label: labels.get(s.key)! })),
    borders: india.shapes("borders"),
    india: india.shapes("outline"),
    rivers: decoder(data.rivers).shapes("rivers"),
  };
}

let loading: Promise<Outline> | null = null;

/** The bundled outline, fetched from the app's own origin once per visit. */
export function loadOutline(): Promise<Outline> {
  loading ??= import("./geoOutline.data.json").then((m) => decodeOutline(m.default as unknown as { india: Topology; land: Topology; rivers: Topology }));
  loading.catch(() => (loading = null)); // offline once is not offline for good
  return loading;
}

export const overlaps = (a: Bounds, b: Bounds) => a.minLat <= b.maxLat && a.maxLat >= b.minLat && a.minLng <= b.maxLng && a.maxLng >= b.minLng;

/** Even-odd point in polygon. */
export function contains(shape: Pick<Shape, "lines">, { latitude: y, longitude: x }: LatLng): boolean {
  let hit = false;
  for (const ring of shape.lines)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}

/**
 * Where a state's name may be written, best first: its usual spot, then, for a state that fills much
 * of the view, points inside the part that is in view, from its middle outwards.
 */
export function labelSpots(state: Shape & { label: LatLng }, view: Bounds): LatLng[] {
  const { label, bounds } = state;
  const spots = label.latitude > view.minLat && label.latitude < view.maxLat && label.longitude > view.minLng && label.longitude < view.maxLng ? [label] : [];
  const [w, h] = [view.maxLng - view.minLng, view.maxLat - view.minLat];
  if (bounds.maxLng - bounds.minLng < w / 3 && bounds.maxLat - bounds.minLat < h / 3) return spots;
  const inside: LatLng[] = [];
  const cols = 14, rows = 9;
  for (let i = 1; i < cols; i++)
    for (let j = 1; j < rows; j++) {
      const p = { longitude: view.minLng + (w * i) / cols, latitude: view.minLat + (h * j) / rows };
      if (contains(state, p)) inside.push(p);
    }
  if (!inside.length) return spots;
  const mid = { latitude: inside.reduce((n, p) => n + p.latitude, 0) / inside.length, longitude: inside.reduce((n, p) => n + p.longitude, 0) / inside.length };
  const far = (p: LatLng) => (p.latitude - mid.latitude) ** 2 + (p.longitude - mid.longitude) ** 2;
  return [...spots, ...inside.sort((a, b) => far(a) - far(b))];
}
