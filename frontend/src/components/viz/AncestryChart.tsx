import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Crosshair } from "lucide-react";
import type { AncestryNode, AncestryOut, VizPerson } from "../../api/types";
import { useAncestry } from "../../api/hooks/viz";
import { useBranches } from "../../api/hooks/family";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { fitFanLabel, fitFanName, type FanName } from "../../lib/fanLabel";
import { buildLegend, COLOR_BYS, colorKey, HIDDEN_COLOR, MEANING, MISSING_FILL, yearsLabel, type ColorBy } from "../../lib/vizColors";
import { ErrorAlert, Spinner } from "../ui/feedback";
import { Checkbox, Field, Select } from "../ui/form";
import { ChartFrame, type LegendItem } from "./ChartFrame";
import { PersonPanel } from "./PersonPanel";
import { AnimatedExport } from "./AnimatedExport";
import { Button } from "../ui/Button";
import { ancestrySummary } from "../../lib/chartSummary";
import { useTextZoom } from "../../lib/textSize";
import { useMedia } from "../../lib/useMedia";
import { PHONE } from "./ChartOptions";
import { SmartAddDialog } from "../../pages/tree/person/SmartAddDialog";

/** ADR-0040: how much of a circle the fan takes. */
export const FAN_SHAPES = ["half", "wide", "full"] as const;
export type FanShape = (typeof FAN_SHAPES)[number];
const SHAPE_SPAN: Record<FanShape, number> = { half: Math.PI, wide: (4 * Math.PI) / 3, full: 2 * Math.PI };

export interface AncestrySettings {
  generations: number;
  colorBy: ColorBy;
  showMissing: boolean;
  shape: FanShape;
}

export const DEFAULT_ANCESTRY: AncestrySettings = { generations: 5, colorBy: "side", showMissing: true, shape: "half" };

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  return `M ${p(r1, a0)} A ${r1} ${r1} 0 0 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
}

interface Drawn {
  slot: number;
  node: AncestryNode | null; // null = research gap
  generation: number;
}

/**
 * Fan chart or pedigree from the ancestry API, with colour modes, gap highlighting and exports.
 * ADR-0040: anyone in the chart can become its centre (`onRecentre`), and a member who may add
 * relationships can fill an empty slot through Smart Add.
 */
export function AncestryChart({
  kind,
  rootId,
  settings,
  onSettings,
  onRecentre,
}: {
  kind: "fan" | "pedigree";
  rootId: string;
  settings: AncestrySettings;
  onSettings: (s: AncestrySettings) => void;
  onRecentre?: (person: VizPerson) => void;
}) {
  const { t, i18n } = useTranslation();
  const phone = useMedia(PHONE);
  const { treeId, can } = useTreeCtx();
  const canAdd = can(Perm.RELATIONSHIP_WRITE);
  const [adding, setAdding] = useState<VizPerson | null>(null);
  const data = useAncestry(treeId, rootId, settings.generations);
  const branches = useBranches(treeId);
  const branchNames = useMemo(() => Object.fromEntries((branches.data ?? []).map((b) => [b.id, b.name])), [branches.data]);
  const [selected, setSelected] = useState<VizPerson | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const set = (patch: Partial<AncestrySettings>) => onSettings({ ...settings, ...patch });
  const a = data.data;
  const keys = useMemo(() => (a?.nodes ?? []).map((n) => colorKey(n.person, settings.colorBy, n.side, branchNames)), [a, settings.colorBy, branchNames]);
  // sides and living / passed away keep their one colour (ADR-0050 §2); the root is drawn in its legend colour
  const legend = useMemo(() => buildLegend(keys, undefined, MEANING[settings.colorBy]), [keys, settings.colorBy]);
  const legendItems: LegendItem[] = [
    ...legend.entries.map((e) => ({ key: e.key, color: e.color, label: `${labelForKey(e.key, settings.colorBy, t)} (${e.count})` })),
    ...(a?.nodes.some((n) => n.hidden) ? [{ key: "hidden", color: HIDDEN_COLOR, label: t("viz.privatePerson") }] : []),
    ...(settings.showMissing && (a?.missing_slots ?? []).length ? [{ key: "missing", color: "#a8a29e", label: t("viz.notRecorded"), pattern: "dashed" as const }] : []),
  ];
  const controls = (
    <>
      <Field label={t("viz.generations")}>
        {(p) => (
          <Select {...p} value={settings.generations} onChange={(e) => set({ generations: Number(e.target.value) })}>
            {[2, 3, 4, 5, 6, 7, 8].map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t("viz.colorBy")}>
        {(p) => (
          <Select {...p} value={settings.colorBy} onChange={(e) => set({ colorBy: e.target.value as ColorBy })}>
            {COLOR_BYS.map((c) => (
              <option key={c} value={c}>
                {t(`viz.colorByOption.${c}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {kind === "fan" && (
        <Field label={t("viz.fan.shape")}>
          {(p) => (
            <Select {...p} value={settings.shape} onChange={(e) => set({ shape: e.target.value as FanShape })}>
              {FAN_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {t(`viz.fan.shapeOption.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <div className="pb-2">
        <Checkbox label={t("viz.showMissing")} checked={settings.showMissing} onChange={(showMissing) => set({ showMissing })} />
      </div>
    </>
  );
  if (data.isLoading) return <Spinner />;
  if (data.error || !a) return <ErrorAlert error={data.error} />;
  const drawn: Drawn[] = [
    ...a.nodes.map((n) => ({ slot: n.slot, node: n, generation: n.generation })),
    ...(settings.showMissing ? (a.missing_slots ?? []).map((s) => ({ slot: s, node: null, generation: Math.floor(Math.log2(s)) })) : []),
  ];
  const fill = (d: Drawn) => (d.node === null ? MISSING_FILL : d.node.hidden ? HIDDEN_COLOR : legend.color(colorKey(d.node.person, settings.colorBy, d.node.side, branchNames)));
  const label = (d: Drawn) => (d.node === null ? t("viz.notRecorded") : d.node.hidden ? t("viz.privatePerson") : d.node.person?.display_name ?? "");
  const aria = (d: Drawn) =>
    d.node?.person
      ? `${d.node.person.display_name}, ${yearsLabel(d.node.person)}, ${t(`viz.side.${d.node.side}`)}`
      : label(d);
  const bySlot = new Map(drawn.map((d) => [d.slot, d]));
  /** The person an empty slot is a parent of (slot n's child is n ÷ 2), when they are named. */
  const childOf = (d: Drawn) => (d.node === null ? bySlot.get(Math.floor(d.slot / 2))?.node?.person ?? null : null);
  const addFor = (d: Drawn) => (canAdd ? childOf(d) : null);
  const choose = (d: Drawn) => {
    if (d.node?.person) setSelected(d.node.person);
    else {
      const child = addFor(d);
      if (child) setAdding(child);
    }
  };
  const recentre = onRecentre
    ? (d: Drawn) => {
        if (d.slot !== 1 && d.node?.person) onRecentre(d.node.person);
      }
    : undefined;
  const second = (d: Drawn) => (d.node?.person ? yearsLabel(d.node.person) || (d.node.person.profile_status === "deceased" ? t("enum.profileStatus.deceased") : "") : "");
  // a phone has no room for rings with nobody and nothing to add in them: what is recorded is drawn larger
  const shown = phone ? Math.min(a.generations, Math.max(2, ...drawn.map((d) => d.generation))) : a.generations;
  const svgProps = { svgRef, drawn, generations: shown, phone, fill, label, aria, onChoose: choose, selected: selected?.id, onRecentre: recentre, addFor, second, t };
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <ChartFrame
        title={t(`viz.chart.${kind}`)}
        summary={ancestrySummary(a, t, i18n.language)}
        filename={`${kind}-chart`}
        legend={legendItems}
        controls={controls}
        svgRef={svgRef}
        alternative={<AncestryTable a={a} />}
      >
        {kind === "fan" ? <FanSvg {...svgProps} shape={settings.shape} /> : <PedigreeSvg {...svgProps} />}
      </ChartFrame>
      <div className="space-y-4">
        {selected && (
          <PersonPanel
            person={selected}
            onClose={() => setSelected(null)}
            extra={
              onRecentre && selected.id !== rootId ? (
                <Button size="sm" icon={<Crosshair className="size-4" aria-hidden />} onClick={() => onRecentre(selected)}>
                  {t(`viz.fan.centreOn.${kind}`, { name: selected.display_name })}
                </Button>
              ) : null
            }
          />
        )}
        {adding && <SmartAddDialog anchor={{ id: adding.id, display_name: adding.display_name, profile_status: adding.profile_status, sex_at_birth: adding.sex ?? null }} onClose={() => setAdding(null)} />}
        <AnimatedExport chartType={kind} settings={{ root_person_id: rootId, generations: Math.min(settings.generations, kind === "fan" ? 6 : 5), color_by: settings.colorBy }} />
      </div>
    </div>
  );
}

function labelForKey(key: string, colorBy: ColorBy, t: (k: string) => string): string {
  if (key === "__other__") return t("viz.other");
  if (key === "unknown") return t("common.unknown");
  if (colorBy === "side") return t(`viz.side.${key}`);
  if (colorBy === "completeness") return t(`viz.completenessBand.${key}`);
  if (colorBy === "living") return t(`enum.profileStatus.${key}`);
  return key;
}

interface SvgProps {
  svgRef: React.RefObject<SVGSVGElement>;
  drawn: Drawn[];
  generations: number;
  phone: boolean;
  fill: (d: Drawn) => string;
  label: (d: Drawn) => string;
  aria: (d: Drawn) => string;
  onChoose: (d: Drawn) => void;
  selected?: string;
  /** ADR-0040: double-click (or the panel's button) makes this person the centre. */
  onRecentre?: (d: Drawn) => void;
  /** For an empty slot: the named child a parent could be added to, when the viewer may add one. */
  addFor: (d: Drawn) => VizPerson | null;
  /** Second line: life years, or "Deceased". */
  second: (d: Drawn) => string;
  t: (k: string, o?: Record<string, unknown>) => string;
}

function keyActivate(fn: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };
}

/** Activate on Enter/Space; Shift+Enter (or C) re-centres where that is offered. */
function nodeKeys(d: Drawn, onChoose: (d: Drawn) => void, onRecentre?: (d: Drawn) => void) {
  return (e: React.KeyboardEvent) => {
    if (onRecentre && ((e.key === "Enter" && e.shiftKey) || e.key === "c" || e.key === "C")) {
      e.preventDefault();
      onRecentre(d);
    } else keyActivate(() => onChoose(d))(e);
  };
}

/** Degrees in [0, 360). */
const norm = (deg: number) => ((deg % 360) + 360) % 360;

function FanSvg({ svgRef, drawn, generations, phone, fill, label, aria, onChoose, selected, onRecentre, addFor, second, t, shape }: SvgProps & { shape: FanShape }) {
  const total = SHAPE_SPAN[shape];
  const half = shape === "half";
  const text = useTextZoom();
  // the middle is drawn large enough for the name in it to be read
  const rRoot = phone ? 100 : 92;
  const R = Math.min(440, rRoot + generations * 110);
  const ring = (R - rRoot) / generations;
  // the fan is centred on "up"; its lowest point decides the height
  const start = (3 * Math.PI) / 2 - total / 2;
  const below = half ? 20 : Math.max(rRoot + 10, shape === "full" ? R : R * Math.sin(total / 2 - Math.PI / 2));
  const W = 2 * R + 20;
  const H = R + below + 20;
  const cx = W / 2;
  const cy = R + 10;
  // On a phone the words are sized for the screen, not the drawing: `px` chart units make one screen
  // pixel. Centre and parents fill the screen; what lies further out is reached by moving sideways.
  const screen = phone ? Math.max(window.innerWidth - 42, 0.8 * W * text) : W;
  const px = phone ? (W / screen) * text : 1;
  useLayoutEffect(() => {
    const frame = svgRef.current?.parentElement;
    if (phone && frame) frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2;
  }, [phone, screen, svgRef]);
  const clipBase = `fan${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const root = drawn.find((d) => d.slot === 1);
  const drawnSlots = new Set(drawn.map((d) => d.slot));
  // the name takes two lines, the last word below the others
  const whole = root ? label(root).trim() : "";
  const cut = whole.lastIndexOf(" ");
  const rootNames = cut > 0 ? [whole.slice(0, cut), whole.slice(cut + 1)] : [whole];
  const rootSize = phone ? 13 * px : 17;
  const rootLabel = root
    ? fitFanLabel(rootNames[0], { length: 1.45 * rRoot - 8, thickness: 24 * px, maxFont: rootSize, minFont: 0.7 * rootSize })
    : null;
  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" style={phone ? { width: screen, maxWidth: "none" } : undefined} role="group" aria-label={t("viz.chart.fan")} data-shape={shape}>
      {/* the whole fan's outline, faint, so the chart keeps its shape where nothing is recorded */}
      <g aria-hidden fill="#f7f5f2" stroke="#e7e2db" strokeWidth={1}>
        {Array.from({ length: generations }, (_, k) => k + 1).flatMap((g) =>
          Array.from({ length: 2 ** g }, (_, i) => 2 ** g + i)
            .filter((slot) => !drawnSlots.has(slot))
            .map((slot) => {
              const span = total / 2 ** g;
              const a0 = start + (slot - 2 ** g) * span;
              const r0 = rRoot + (g - 1) * ring + 2;
              return <path key={`bg${slot}`} d={arcPath(cx, cy, r0, r0 + ring - 2, a0, a0 + span)} />;
            }),
        )}
      </g>
      {drawn
        .filter((d) => d.slot > 1)
        .map((d) => {
          const g = d.generation;
          const count = 2 ** g;
          const i = d.slot - count;
          const span = total / count;
          const a0 = start + i * span;
          const a1 = a0 + span;
          const r0 = rRoot + (g - 1) * ring + 2;
          const r1 = r0 + ring - 2;
          const mid = (a0 + a1) / 2;
          const rl = (r0 + r1) / 2;
          const deg = norm((mid * 180) / Math.PI);
          const isSel = d.node?.person?.id === selected && !!selected;
          const maxFont = px * (g <= 2 ? 15 : phone ? 13 : g === 3 ? 12 : g === 4 ? 10 : 8);
          const minFont = px * (phone || g <= 2 ? 11 : g === 3 ? 9 : 8);
          // Every name runs along its arc, as in the inner rings, and keeps its ends inside the sector;
          // a long name takes two lines (given names above the family name) before it is shortened.
          const cap = Math.min(maxFont, (r1 - r0) * 0.75);
          const along = (r: number) => 2 * Math.min(r * Math.tan(Math.min(span, Math.PI * 0.9) / 2) * 0.92, Math.sqrt(Math.max(0, (r1 - 2) ** 2 - (r + cap / 2) ** 2))) - 8;
          const arcSpace = { length: along(rl), thickness: r1 - r0, twoLineLength: Math.min(along(rl - 0.65 * cap), along(rl + 0.65 * cap)) };
          const child = addFor(d);
          let radial = false;
          let space: { length: number; thickness: number } = arcSpace;
          let fitted: FanName =
            d.node === null ? { lines: [child ? "+" : "?"], fontSize: Math.min(maxFont + 2, 14 * px) } : fitFanName(label(d), { ...arcSpace, maxFont, minFont });
          if (d.node !== null && (fitted.lines.length === 0 || fitted.lines.some((l) => l.endsWith("…")))) {
            // only a sector too narrow to show the name along it without cutting letters (the
            // outermost rings) writes it from the inner to the outer edge instead: when the name fits whole that way, or when
            // the arc would show fewer than four letters of it
            const across = { length: r1 - r0 - 8, thickness: r0 * span - 2 };
            const l = fitFanLabel(label(d), { ...across, maxFont, minFont });
            const shownOf = (t: string) => [...t.replace(/…$/, "")].length;
            const arcShows = fitted.lines.length ? Math.max(...fitted.lines.map(shownOf)) : 0;
            if (l.text && (!l.text.endsWith("…") || (arcShows < 4 && shownOf(l.text) > arcShows))) {
              radial = true;
              space = across;
              fitted = { lines: [l.text], fontSize: l.fontSize };
            }
          }
          // radial labels read outward on the right, inward on the left; the others stay upright
          const rot = radial ? (deg > 270 || deg < 90 ? deg : deg + 180) : deg > 0 && deg < 180 ? deg - 90 : deg + 90;
          // a second line (life years) when the name took one line and the sector is thick enough
          const sub = d.node?.person && fitted.lines.length === 1 ? fitFanLabel(second(d), { ...space, thickness: space.thickness - fitted.fontSize * 1.3, maxFont: Math.max(minFont, fitted.fontSize - 2), minFont: phone ? minFont : Math.max(8, minFont - 1) }) : null;
          const withYears = !!sub?.text && space.thickness >= (fitted.fontSize + sub.fontSize) * 1.35;
          const rows = [...fitted.lines.map((text) => ({ text, size: fitted.fontSize, years: false })), ...(withYears ? [{ text: sub!.text, size: sub!.fontSize, years: true }] : [])];
          const offsets = rows.length === 2 ? [-rows[1].size * 0.6, rows[0].size * 0.65] : [0];
          const tx = cx + rl * Math.cos(mid);
          const ty = cy + rl * Math.sin(mid);
          const clipId = `${clipBase}-${d.slot}`;
          const interactive = !!d.node?.person || !!child;
          const ariaLabel = child ? t("viz.fan.addParent", { name: child.display_name }) : aria(d);
          return (
            <g
              key={d.slot}
              data-slot={d.slot}
              tabIndex={interactive ? 0 : -1}
              role={interactive ? "button" : "img"}
              aria-label={ariaLabel}
              onClick={() => onChoose(d)}
              onDoubleClick={onRecentre && d.node?.person ? () => onRecentre(d) : undefined}
              onKeyDown={nodeKeys(d, onChoose, d.node?.person ? onRecentre : undefined)}
              className={interactive ? "cursor-pointer focus:outline-none [&:focus>path]:stroke-[#1f1a17] [&:focus>path]:stroke-[3]" : ""}
            >
              {interactive && <title>{ariaLabel}</title>}
              <path
                d={arcPath(cx, cy, r0, r1, a0, a1)}
                fill={child ? "#fdf3ee" : fill(d)}
                fillOpacity={d.node?.person ? 0.88 : 1}
                stroke={isSel ? "#1f1a17" : d.node === null ? (child ? "#b4441c" : "#a8a29e") : "#fff"}
                strokeWidth={isSel ? 3 : 1.5}
                strokeDasharray={d.node === null ? "4 3" : undefined}
              />
              {g <= 6 && rows.length > 0 && (
                <>
                  <clipPath id={clipId}>
                    <path d={arcPath(cx, cy, r0, r1, a0, a1)} />
                  </clipPath>
                  {/* the clip sits on an unrotated group so it is applied in the chart's own coordinates */}
                  <g clipPath={`url(#${clipId})`} pointerEvents="none">
                    <g transform={`rotate(${rot} ${tx} ${ty})`} data-orient={radial ? "radial" : "arc"}>
                    {rows.map((row, k) => (
                      <text
                        key={k}
                        data-line={row.years ? "years" : "name"}
                        x={tx}
                        y={ty + offsets[k]}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={row.size}
                        fill={row.years ? "#fff" : d.node?.person ? "#fff" : child ? "#9a3412" : "#57534e"}
                        fillOpacity={row.years ? 0.92 : undefined}
                        fontWeight={row.years ? undefined : 600}
                      >
                        {row.text}
                      </text>
                    ))}
                    </g>
                  </g>
                </>
              )}
            </g>
          );
        })}
      {drawn
        .filter((d) => d.slot === 1)
        .map((d) => (
          <g key="root" data-slot={1} tabIndex={0} role="button" aria-label={aria(d)} onClick={() => onChoose(d)} onKeyDown={keyActivate(() => onChoose(d))} className="cursor-pointer focus:outline-none">
            {half ? <path d={arcPath(cx, cy, 0, rRoot, Math.PI, 2 * Math.PI)} fill={fill(d)} /> : <circle cx={cx} cy={cy} r={rRoot} fill={fill(d)} />}
            {rootNames.map((line, i) => {
              const size = rootLabel?.fontSize || rootSize;
              const y = (half ? cy - 30 : cy + 16) - (rootNames.length - i) * size * 1.25;
              return (
                <text key={i} x={cx} y={y + size * 0.35} textAnchor="middle" fontSize={size} fontWeight={700} fill={d.node?.person ? "#fff" : "#57534e"} pointerEvents="none">
                  {i === 0 ? rootLabel?.text : fitFanLabel(line, { length: 1.6 * rRoot, thickness: 24 * px, maxFont: size, minFont: size * 0.7 }).text}
                </text>
              );
            })}
            <text x={cx} y={half ? cy - 16 : cy + 32} textAnchor="middle" fontSize={phone ? 11 * px : 15} fill="#fff" pointerEvents="none">
              {d.node?.person ? yearsLabel(d.node.person) : ""}
            </text>
          </g>
        ))}
    </svg>
  );
}

function PedigreeSvg({ svgRef, drawn, generations, phone, fill, label, aria, onChoose, selected, onRecentre, addFor, t }: SvgProps) {
  const cols = generations + 1;
  const W = phone ? cols * 190 : Math.max(900, cols * 190);
  const rows = 2 ** Math.min(generations, 6);
  const H = Math.max(420, rows * 26);
  const colW = W / cols;
  const boxW = colW - 26;
  const pos = (slot: number) => {
    const g = Math.floor(Math.log2(slot));
    const idx = slot - 2 ** g;
    return { x: 8 + g * colW, y: ((idx + 0.5) * H) / 2 ** g, g };
  };
  const bySlot = new Map(drawn.map((d) => [d.slot, d]));
  return (
    <div className="overflow-x-auto">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ minWidth: Math.min(W, 1200) }} className="h-auto w-full" role="group" aria-label={t("viz.chart.pedigree")}>
        {drawn
          .filter((d) => d.slot > 1 && bySlot.has(Math.floor(d.slot / 2)))
          .map((d) => {
            const c = pos(Math.floor(d.slot / 2));
            const p = pos(d.slot);
            const sx = c.x + boxW;
            return <path key={`l${d.slot}`} d={`M ${sx} ${c.y} H ${sx + 10} V ${p.y} H ${p.x}`} fill="none" stroke="#8a7455" strokeWidth={1.5} />;
          })}
        {drawn.map((d) => {
          const { x, y, g } = pos(d.slot);
          const h = g <= 3 ? 44 : g <= 5 ? 22 : 14;
          const isSel = d.node?.person?.id === selected && !!selected;
          const child = addFor(d);
          const interactive = !!d.node?.person || !!child;
          return (
            <g
              key={d.slot}
              data-slot={d.slot}
              transform={`translate(${x} ${y - h / 2})`}
              tabIndex={interactive ? 0 : -1}
              role={interactive ? "button" : "img"}
              aria-label={child ? t("viz.fan.addParent", { name: child.display_name }) : aria(d)}
              onClick={() => onChoose(d)}
              onDoubleClick={onRecentre && d.node?.person && d.slot !== 1 ? () => onRecentre(d) : undefined}
              onKeyDown={nodeKeys(d, onChoose, d.node?.person ? onRecentre : undefined)}
              className={interactive ? "cursor-pointer focus:outline-none [&:focus>rect]:stroke-[3]" : ""}
            >
              <rect
                width={boxW}
                height={h}
                rx={6}
                fill={d.node?.person ? "#fff" : fill(d)}
                stroke={isSel ? "#1f1a17" : d.node?.person ? fill(d) : "#a8a29e"}
                strokeWidth={isSel ? 3 : 2}
                strokeDasharray={d.node === null ? "4 3" : undefined}
              />
              {d.node?.person && <rect width={5} height={h} rx={2} fill={fill(d)} />}
              <text x={10} y={h > 30 ? 18 : h / 2 + 4} fontSize={h > 30 ? 13 : h > 16 ? 11 : 9} fontWeight={600} fill="#1f1a17" pointerEvents="none">
                {child ? `+ ${truncate(t("viz.fan.addParentShort"), 24)}` : truncate(label(d), h > 30 ? 26 : 24)}
              </text>
              {h > 30 && d.node?.person && (
                <text x={10} y={35} fontSize={11} fill="#6b5e55" pointerEvents="none">
                  {truncate([yearsLabel(d.node.person), d.node.person.birth_place?.name].filter(Boolean).join(" · "), 32)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function AncestryTable({ a }: { a: AncestryOut }) {
  const { t, i18n } = useTranslation();
  return (
    <table className="w-full text-left">
      <caption className="sr-only">{ancestrySummary(a, t, i18n.language)}</caption>
      <thead>
        <tr className="border-b border-stone-200">
          <th scope="col" className="py-1 pr-2">#</th>
          <th scope="col" className="py-1 pr-2">{t("viz.col.generation")}</th>
          <th scope="col" className="py-1 pr-2">{t("viz.col.side")}</th>
          <th scope="col" className="py-1 pr-2">{t("viz.col.person")}</th>
          <th scope="col" className="py-1 pr-2">{t("viz.col.life")}</th>
          <th scope="col" className="py-1">{t("viz.col.birthPlace")}</th>
        </tr>
      </thead>
      <tbody>
        {a.nodes.map((n) => (
          <tr key={n.slot} className="border-b border-stone-100">
            <td className="py-1 pr-2">{n.slot}</td>
            <td className="py-1 pr-2">{n.generation}</td>
            <td className="py-1 pr-2">{t(`viz.side.${n.side}`)}</td>
            <td className="py-1 pr-2">{n.hidden ? t("viz.privatePerson") : n.person?.display_name}</td>
            <td className="py-1 pr-2">{n.person ? yearsLabel(n.person) : ""}</td>
            <td className="py-1">{n.person?.birth_place?.name ?? ""}</td>
          </tr>
        ))}
        {(a.missing_slots ?? []).map((s) => (
          <tr key={`m${s}`} className="border-b border-stone-100 text-ink-muted">
            <td className="py-1 pr-2">{s}</td>
            <td className="py-1 pr-2">{Math.floor(Math.log2(s))}</td>
            <td className="py-1 pr-2" />
            <td className="py-1 pr-2" colSpan={3}>
              {t("viz.notRecorded")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
