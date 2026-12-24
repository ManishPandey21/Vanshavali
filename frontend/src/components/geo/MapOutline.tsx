import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Bounds, LatLng } from "../../lib/geo";
import { labelSpots, loadOutline, overlaps, type Line, type Outline, type Shape } from "../../lib/geoOutline";

/** Fixed colours, not theme variables: a downloaded map must look the same as the one on screen. */
export const MAP_COLORS = {
  sea: "#e4ebe8",
  land: "#ebe4d5",
  india: "#fbf6ea",
  border: "#cdb68f",
  outline: "#9a7b4f",
  river: "#8fb4c2",
  stateName: "#75634a",
  riverName: "#3f6b7c",
};

/** A rectangle on the drawing that a name may not cover. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const clash = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The outline once it has loaded; the map works without it until then, and if it cannot load. */
export function useOutline(enabled: boolean): Outline | null {
  const [outline, setOutline] = useState<Outline | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadOutline().then(
      (o) => live && setOutline(o),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [enabled]);
  return outline;
}

type Project = (p: LatLng) => { x: number; y: number };

function pathOf(shapes: Shape[], view: Bounds, project: Project, closed: boolean): string {
  const line = (l: Line) =>
    l
      .map(([longitude, latitude], i) => {
        const { x, y } = project({ latitude, longitude });
        return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join("") + (closed ? "Z" : "");
  return shapes
    .filter((s) => overlaps(s.bounds, view))
    .flatMap((s) => s.lines.map(line))
    .join("");
}

/**
 * Land, states and rivers under the family's places, for orientation. Decorative: the places are
 * named by their markers and listed in the table.
 */
export function MapOutline({ outline, view, project, width, height, labelSize, taken }: { outline: Outline; view: Bounds; project: Project; width: number; height: number; labelSize: number; taken: Box[] }) {
  const { t } = useTranslation();
  const paths = useMemo(
    () => ({
      land: pathOf(outline.land, view, project, true),
      states: pathOf(outline.states, view, project, true),
      borders: pathOf(outline.borders, view, project, false),
      india: pathOf(outline.india, view, project, false),
      rivers: pathOf(outline.rivers, view, project, false),
    }),
    [outline, view, project],
  );

  const names: { key: string; text: string; x: number; y: number; river: boolean }[] = [];
  const used = [...taken];
  /** Writes a name where it covers neither a place nor another name; otherwise leaves it out. */
  const write = (key: string, text: string, at: LatLng, river: boolean) => {
    const { x, y } = project(at);
    const w = text.length * labelSize * (river ? 0.5 : 0.62);
    const box = { x: x - w / 2, y: y - labelSize * 0.7, w, h: labelSize * 1.4 };
    if (box.x < 4 || box.x + w > width - 4 || box.y < 4 || box.y + box.h > height - labelSize * 1.2) return false;
    if (used.some((u) => clash(u, box))) return false;
    used.push(box);
    names.push({ key, text, x, y: y + labelSize / 3, river });
    return true;
  };
  for (const s of outline.states) {
    if (!overlaps(s.bounds, view)) continue;
    const text = t(`familyMap.state.${s.key}`);
    const west = project({ latitude: s.bounds.minLat, longitude: s.bounds.minLng }).x;
    const east = project({ latitude: s.bounds.minLat, longitude: s.bounds.maxLng }).x;
    // a name longer than its state would sit on the neighbours: it appears when the map is closer
    if (east - west < text.length * labelSize * 0.55) continue;
    labelSpots(s, view).some((spot) => write(s.key, text, spot, false));
  }
  // river names only on a closer map
  if (view.maxLat - view.minLat < 12)
    for (const r of outline.rivers) {
      const seen = r.lines.flat().filter(([lng, lat]) => lat > view.minLat && lat < view.maxLat && lng > view.minLng && lng < view.maxLng);
      const text = t(`familyMap.river.${r.key}`);
      for (const at of [0.5, 0.25, 0.75]) {
        const p = seen[Math.floor(seen.length * at)];
        if (p && write(r.key, text, { longitude: p[0], latitude: p[1] }, true)) break;
      }
    }

  return (
    <g aria-hidden data-testid="map-outline" pointerEvents="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={paths.land} fill={MAP_COLORS.land} fillRule="evenodd" />
      <path d={paths.states} fill={MAP_COLORS.india} fillRule="evenodd" data-layer="states" />
      <path d={paths.rivers} fill="none" stroke={MAP_COLORS.river} strokeWidth={1.4} data-layer="rivers" />
      <path d={paths.borders} fill="none" stroke={MAP_COLORS.border} strokeWidth={1} data-layer="borders" />
      <path d={paths.india} fill="none" stroke={MAP_COLORS.outline} strokeWidth={1.3} data-layer="india" />
      {names.map((n) => (
        <text
          key={`${n.river ? "r" : "s"}${n.key}`}
          x={n.x}
          y={n.y}
          textAnchor="middle"
          fontSize={labelSize * (n.river ? 0.85 : 0.95)}
          fontStyle={n.river ? "italic" : undefined}
          fontWeight={n.river ? undefined : 600}
          fill={n.river ? MAP_COLORS.riverName : MAP_COLORS.stateName}
          stroke={MAP_COLORS.india}
          strokeWidth={labelSize / 5}
          paintOrder="stroke"
        >
          {n.text}
        </text>
      ))}
    </g>
  );
}
