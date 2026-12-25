import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { mapBounds, formatCoords, gridLines, osmLink, projector, visibleBounds, type LatLng } from "../../lib/geo";
import { MAP_COLORS, MapOutline, useOutline, type Box } from "./MapOutline";

export interface MapPin extends LatLng {
  id: string;
  label: string;
  /** The place as recorded or linked; null when only coordinates are known (never inferred). */
  place?: string | null;
  kind: string; // event | heritage | property | place
  precision?: string | null;
  coarsened?: boolean;
  year?: number | null;
  category?: string | null;
}

export interface MapRoute {
  id: string;
  label: string;
  from: LatLng;
  to: LatLng;
  fromLabel: string;
  toLabel: string;
  year?: number | null;
}

const KIND_STYLE: Record<string, { color: string; shape: "circle" | "diamond" | "square" | "triangle" }> = {
  event: { color: "#9f1239", shape: "circle" },
  heritage: { color: "#a16207", shape: "diamond" },
  property: { color: "#047857", shape: "square" },
  place: { color: "#1d4ed8", shape: "triangle" },
};

function Marker({ kind, x, y, r }: { kind: string; x: number; y: number; r: number }) {
  const s = KIND_STYLE[kind] ?? KIND_STYLE.event;
  const common = { fill: s.color, stroke: "#fff", strokeWidth: 1.5 };
  if (s.shape === "diamond") return <polygon points={`${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`} {...common} />;
  if (s.shape === "square") return <rect x={x - r * 0.8} y={y - r * 0.8} width={r * 1.6} height={r * 1.6} {...common} />;
  if (s.shape === "triangle") return <polygon points={`${x},${y - r} ${x + r},${y + r * 0.8} ${x - r},${y + r * 0.8}`} {...common} />;
  return <circle cx={x} cy={y} r={r * 0.85} {...common} />;
}

/** Records drawn on one spot share a marker; otherwise the top one would hide the rest. */
interface PinGroup {
  key: string;
  pins: MapPin[];
  places: string[];
}

/** Beyond this many markers, names are shown only for the selected one so they stay legible. */
const MAX_LABELLED = 12;

function groupPins(pins: MapPin[]): PinGroup[] {
  const groups = new Map<string, PinGroup>();
  for (const p of pins) {
    const key = `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`;
    const g = groups.get(key) ?? { key, pins: [], places: [] };
    g.pins.push(p);
    if (p.place && !g.places.includes(p.place)) g.places.push(p.place);
    groups.set(key, g);
  }
  return [...groups.values()];
}

const shorten = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Tile-free map preview: projected points and migration routes over bundled state outlines and
 * rivers (ADR-0047), with a full table as the text alternative. No request leaves the app unless
 * the user opens an OpenStreetMap link.
 */
export function MapPreview({ pins, routes = [], height: wideHeight = 360, title, svgRef }: { pins: MapPin[]; routes?: MapRoute[]; height?: number; title: string; svgRef?: RefObject<SVGSVGElement> }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const width = 720;
  // the drawing scales with its box: keep place names about 12 px on screen, even on a phone
  const boxRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(width);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setShown(entry.contentRect.width || width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pins.length, routes.length]); // the box exists only once there is something to draw
  /** Drawing units per screen pixel: markers and names keep their size on a phone. */
  const k = Math.min(2.4, Math.max(1, width / Math.max(shown, 1)));
  const labelSize = 12.5 * k;
  // a phone is narrow: a square map uses its height instead of shrinking the country
  const height = shown < 560 ? width : wideHeight;
  const all = useMemo(() => [...pins, ...routes.flatMap((r) => [r.from, r.to])], [pins, routes]);
  const frame = useMemo(() => {
    const b = mapBounds(all);
    return b && { project: projector(b, width, height), view: visibleBounds(b, width, height) };
  }, [all, height]);
  const outline = useOutline(!!frame);
  if (!frame) return <p className="text-sm text-ink-muted">{t("geo.noPoints")}</p>;
  const { project, view } = frame;
  const grid = gridLines(view);
  const groups = groupPins(pins);
  const sel = groups.find((g) => g.key === selected) ?? null;
  const unnamed = t("geo.placeUnnamed");
  const pinText = (p: MapPin) => `${p.label}${p.year ? ` (${p.year})` : ""}`;
  const groupName = (g: PinGroup) =>
    g.pins.length === 1
      ? `${pinText(g.pins[0])}, ${g.pins[0].place ?? unnamed}`
      : t("geo.pointGroup", { count: g.pins.length, place: g.places.join(" / ") || unnamed });
  const kinds = [...new Set(pins.map((p) => p.kind))];
  /** The place name beside a marker, and the room it takes. */
  const placeName = (g: PinGroup) => {
    const { x, y } = project(g.pins[0]);
    const text = shorten(g.places.join(" / "));
    if (!text || (g.key !== selected && groups.length > MAX_LABELLED)) return null;
    const w = text.length * labelSize * 0.55;
    // names near the right edge sit to the marker's left so they are not cut off
    const left = x + 14 * k + w > width;
    return { text, left, box: { x: left ? x - 13 * k - w : x + 14 * k, y: y - labelSize * 0.7, w, h: labelSize * 1.4 } };
  };
  const taken: Box[] = groups.flatMap((g) => {
    const { x, y } = project(g.pins[0]);
    const name = placeName(g);
    return [{ x: x - 12 * k, y: y - 12 * k, w: 24 * k, h: 24 * k }, ...(name ? [name.box] : [])];
  });
  return (
    <figure className="space-y-2">
      <div ref={boxRef} className="overflow-hidden rounded-xl border border-stone-200">
        <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="group" aria-label={t("geo.mapLabel", { title, count: pins.length })}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c2d12" />
            </marker>
          </defs>
          <rect width={width} height={height} fill={outline ? MAP_COLORS.sea : "#f4efe4"} />
          {outline && <MapOutline outline={outline} view={view} project={project} width={width} height={height} labelSize={labelSize} taken={taken} />}
          {grid.lats.map((lat) => {
            const y = project({ latitude: lat, longitude: view.minLng }).y;
            return (
              <g key={`lat${lat}`}>
                <line x1={0} x2={width} y1={y} y2={y} stroke="#b8ab93" strokeOpacity={0.45} strokeDasharray="2 5" />
                <text x={4} y={y - 3} fontSize={10 * k} fill="#57534e" aria-hidden>
                  {lat}°
                </text>
              </g>
            );
          })}
          {grid.lngs.map((lng) => {
            const x = project({ latitude: view.minLat, longitude: lng }).x;
            return (
              <g key={`lng${lng}`}>
                <line x1={x} x2={x} y1={0} y2={height} stroke="#b8ab93" strokeOpacity={0.45} strokeDasharray="2 5" />
                <text x={x + 3} y={height - 4} fontSize={10 * k} fill="#57534e" aria-hidden>
                  {lng}°
                </text>
              </g>
            );
          })}
          {routes.map((r) => {
            const a = project(r.from);
            const c = project(r.to);
            const mx = (a.x + c.x) / 2 - (c.y - a.y) * 0.25;
            const my = (a.y + c.y) / 2 + (c.x - a.x) * 0.25;
            return (
              <path key={r.id} d={`M ${a.x} ${a.y} Q ${mx} ${my} ${c.x} ${c.y}`} fill="none" stroke="#7c2d12" strokeWidth={2 * k} markerEnd="url(#arrow)" opacity={0.8}>
                <title>{`${r.label}: ${r.fromLabel} → ${r.toLabel}${r.year ? ` (${r.year})` : ""}`}</title>
              </path>
            );
          })}
          {groups.map((g) => {
            const { x, y } = project(g.pins[0]);
            const active = g.key === selected;
            const first = g.pins[0];
            const name = placeName(g);
            return (
              <g
                key={g.key}
                role="button"
                tabIndex={0}
                aria-label={groupName(g)}
                aria-pressed={active}
                className="cursor-pointer focus:outline-none [&:focus>circle.ring]:stroke-[3]"
                onClick={() => setSelected(active ? null : g.key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected(active ? null : g.key);
                  }
                }}
              >
                {g.pins.some((p) => p.coarsened) && <circle cx={x} cy={y} r={16 * k} fill="#a8a29e" opacity={0.25} />}
                <circle className="ring" cx={x} cy={y} r={12 * k} fill="transparent" stroke={active ? "#1f1a17" : "transparent"} strokeWidth={2 * k} />
                <Marker kind={first.kind} x={x} y={y} r={7 * k} />
                {g.pins.length > 1 && (
                  <g aria-hidden>
                    <circle cx={x + 9 * k} cy={y - 9 * k} r={7.5 * k} fill="#1f1a17" stroke="#fff" strokeWidth={1.5 * k} />
                    <text x={x + 9 * k} y={y - 5.5 * k} fontSize={10 * k} fontWeight={700} textAnchor="middle" fill="#fff">
                      {g.pins.length}
                    </text>
                  </g>
                )}
                {name && (
                  <text
                    {...(name.left ? { x: x - 13 * k, textAnchor: "end" } : { x: x + 14 * k })}
                    y={y + labelSize / 3} fontSize={labelSize} fontWeight={600} fill="#1f1a17" stroke={MAP_COLORS.india} strokeWidth={labelSize / 4} paintOrder="stroke" aria-hidden>
                    {name.text}
                  </text>
                )}
                <title>{groupName(g)}</title>
              </g>
            );
          })}
          {/* the licence asks for credit wherever the outline goes: shown in downloaded files */}
          {outline && (
            <text data-export-only display="none" x={width - 6} y={height - 16 * k} textAnchor="end" fontSize={9} fill="#57534e" stroke={MAP_COLORS.india} strokeWidth={3} paintOrder="stroke">
              {t("familyMap.credit")}
            </text>
          )}
        </svg>
      </div>
      <figcaption className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        {kinds.map((k) => (
          <span key={k} className="inline-flex items-center gap-1">
            <svg width="14" height="14" aria-hidden>
              <Marker kind={k} x={7} y={7} r={6} />
            </svg>
            {t(`geo.kind.${k}`)}
          </span>
        ))}
        {routes.length > 0 && <span>→ {t("geo.migrationRoutes", { count: routes.length })}</span>}
        <span>{t("geo.noTiles")}</span>
        {outline && (
          <span>
            {t("familyMap.about")} {t("familyMap.credit")}
          </span>
        )}
      </figcaption>
      {sel && (
        <div className="card space-y-2 p-3 text-sm" role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{sel.places.join(" / ") || unnamed}</strong> · {formatCoords(sel.pins[0])}
              {sel.pins.length > 1 ? ` · ${t("geo.recordsHere", { count: sel.pins.length })}` : ""}
            </span>
            <a href={osmLink(sel.pins[0])} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-kumkum-800 underline">
              {t("geo.openOsm")} <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
          <ul className="space-y-0.5">
            {sel.pins.map((p) => (
              <li key={p.id}>
                {pinText(p)} · {p.place ?? unnamed} · {t(`enum.locationPrecision.${p.precision ?? "unknown"}`)}
                {p.coarsened ? ` · ${t("geo.coarsened")}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-kumkum-800">{t("geo.listView", { count: pins.length + routes.length })}</summary>
        <table className="mt-2 w-full text-left text-sm">
          <caption className="sr-only">{t("geo.tableCaption", { title })}</caption>
          <thead>
            <tr className="border-b border-stone-200">
              <th scope="col" className="py-1 pr-2">{t("geo.col.what")}</th>
              <th scope="col" className="py-1 pr-2">{t("geo.col.kind")}</th>
              <th scope="col" className="py-1 pr-2">{t("geo.col.place")}</th>
              <th scope="col" className="py-1 pr-2">{t("geo.col.where")}</th>
              <th scope="col" className="py-1">{t("geo.col.precision")}</th>
            </tr>
          </thead>
          <tbody>
            {pins.map((p) => (
              <tr key={p.id} className="border-b border-stone-100">
                <td className="py-1 pr-2">{p.label}{p.year ? ` (${p.year})` : ""}</td>
                <td className="py-1 pr-2">{t(`geo.kind.${p.kind}`)}</td>
                <td className="py-1 pr-2">{p.place ?? <span className="text-ink-muted">{unnamed}</span>}</td>
                <td className="py-1 pr-2">{formatCoords(p)}</td>
                <td className="py-1">{t(`enum.locationPrecision.${p.precision ?? "unknown"}`)}{p.coarsened ? ` (${t("geo.coarsened")})` : ""}</td>
              </tr>
            ))}
            {routes.map((r) => (
              <tr key={r.id} className="border-b border-stone-100">
                <td className="py-1 pr-2">{r.label}{r.year ? ` (${r.year})` : ""}</td>
                <td className="py-1 pr-2">{t("geo.kind.migration")}</td>
                <td className="py-1 pr-2" colSpan={3}>{r.fromLabel} → {r.toLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
