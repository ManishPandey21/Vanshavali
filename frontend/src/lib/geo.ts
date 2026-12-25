/** Small, dependency-free geo helpers for the tile-free map preview (ADR-0017 §maps). */

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Bounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export function boundsOf(points: LatLng[], padDeg = 0.5, minSpanDeg = 2): Bounds | null {
  if (!points.length) return null;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLng = Math.min(minLng, p.longitude);
    maxLng = Math.max(maxLng, p.longitude);
  }
  // at least ~2° across so a single village is not drawn at infinite zoom
  const padLat = Math.max(padDeg, (minSpanDeg - (maxLat - minLat)) / 2);
  const padLng = Math.max(padDeg, (minSpanDeg - (maxLng - minLng)) / 2);
  return { minLat: minLat - padLat, maxLat: maxLat + padLat, minLng: minLng - padLng, maxLng: maxLng + padLng };
}

/** All of India, islands included, as the outline draws it. */
export const INDIA: Bounds = { minLat: 6.4, maxLat: 37.4, minLng: 67.7, maxLng: 97.8 };

/**
 * What a map of these points shows: at least 4° across, so a single village is seen with a state
 * border or a river; and the whole country, never part of it, once places in India are far apart.
 */
export function mapBounds(points: LatLng[]): Bounds | null {
  const b = boundsOf(points, 0.5, 4);
  if (!b) return null;
  const inIndia = points.every((p) => p.latitude > INDIA.minLat && p.latitude < INDIA.maxLat && p.longitude > INDIA.minLng && p.longitude < INDIA.maxLng);
  return inIndia && Math.max(b.maxLat - b.minLat, b.maxLng - b.minLng) > 12 ? INDIA : b;
}

/** Equirectangular projection corrected for latitude (good enough at district/state scale). */
export function projector(b: Bounds, width: number, height: number) {
  const midLat = ((b.minLat + b.maxLat) / 2) * (Math.PI / 180);
  const kx = Math.cos(midLat);
  const spanX = (b.maxLng - b.minLng) * kx;
  const spanY = b.maxLat - b.minLat;
  const scale = Math.min(width / spanX, height / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  return (p: LatLng) => ({
    x: offX + (p.longitude - b.minLng) * kx * scale,
    y: offY + (b.maxLat - p.latitude) * scale,
  });
}

/** Everything the drawing shows: the projected bounds plus the margin that keeps its proportions. */
export function visibleBounds(b: Bounds, width: number, height: number): Bounds {
  const project = projector(b, width, height);
  const topLeft = project({ latitude: b.maxLat, longitude: b.minLng });
  const bottomRight = project({ latitude: b.minLat, longitude: b.maxLng });
  const lngPerPx = (b.maxLng - b.minLng) / (bottomRight.x - topLeft.x);
  const latPerPx = (b.maxLat - b.minLat) / (bottomRight.y - topLeft.y);
  return {
    minLng: b.minLng - topLeft.x * lngPerPx,
    maxLng: b.maxLng + (width - bottomRight.x) * lngPerPx,
    minLat: b.minLat - (height - bottomRight.y) * latPerPx,
    maxLat: b.maxLat + topLeft.y * latPerPx,
  };
}

export function gridLines(b: Bounds): { lats: number[]; lngs: number[]; step: number } {
  const span = Math.max(b.maxLat - b.minLat, b.maxLng - b.minLng);
  const step = span > 40 ? 10 : span > 15 ? 5 : span > 6 ? 2 : span > 2 ? 1 : 0.5;
  const range = (lo: number, hi: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Number(v.toFixed(2)));
    return out;
  };
  return { lats: range(b.minLat, b.maxLat), lngs: range(b.minLng, b.maxLng), step };
}

export function formatCoords(p: LatLng): string {
  const ns = p.latitude >= 0 ? "N" : "S";
  const ew = p.longitude >= 0 ? "E" : "W";
  return `${Math.abs(p.latitude).toFixed(3)}° ${ns}, ${Math.abs(p.longitude).toFixed(3)}° ${ew}`;
}

/** Link the user may choose to follow; nothing is sent to a third party unless they click it. */
export function osmLink(p: LatLng, zoom = 12): string {
  return `https://www.openstreetmap.org/?mlat=${p.latitude.toFixed(5)}&mlon=${p.longitude.toFixed(5)}#map=${zoom}/${p.latitude.toFixed(5)}/${p.longitude.toFixed(5)}`;
}

export function parseCoordinate(raw: string, kind: "lat" | "lng"): number | null | "invalid" {
  const v = raw.trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return "invalid";
  const limit = kind === "lat" ? 90 : 180;
  return Math.abs(n) <= limit ? n : "invalid";
}
