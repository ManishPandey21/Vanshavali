import { interpolate, settle, useCurrentFrame } from "../stage";
import { Caption } from "../Caption";
import { Frame, Legend } from "../components";
import { lineageDash } from "@app/components/tree/ConnectorLines";
import { fitName } from "@app/lib/cardText";
import { LineKey, keyOf } from "../LineKey";
import { sayer } from "../words";
import { colorFor, themeOf } from "../theme";
import { FPS, TITLE_FRAMES, fanKinFrame, fanRings, slotFrame } from "../timing";
import type { FanPayload, RenderProps, SlotNode } from "../types";

const W = 1280;
const H = 720;

function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(r1, a0)} A ${r1} ${r1} 0 ${large} 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
}

/** Animated fan chart: the root at the centre, each generation's ring sweeping in, outward. */
export function FanChart(props: RenderProps) {
  const data = props.data as FanPayload;
  const frame = useCurrentFrame();
  const gens = fanRings(data);
  const cx = W / 2;
  const cy = H - 62;
  const rRoot = 88;
  // the outermost ring is thin when nobody is recorded there; the caption stands above the fan
  const thin = 0.3;
  const outer = data.nodes.some((n) => n.generation === gens) ? 1 : thin;
  const ring = Math.min(140, (cy - (data.kin ? 96 : 30) - rRoot) / (gens - 1 + outer));
  const bySlot = new Map<number, SlotNode>(data.nodes.map((n) => [n.slot, n]));
  const missing = new Set(data.missingSlots);
  const repeated = new Set(data.repeatedSlots ?? []);
  const say = sayer(props);
  const key = keyOf(data.nodes.filter((n) => n.slot > 1).map((n) => ({ type: n.parentType, lineage: n.parentLineage })), [], false);
  const keys = data.legend.map((l) => l.key);
  const perGen = 1.2 * FPS;
  const closing = data.kin ? frame - fanKinFrame(data) : -1;
  const lit = interpolate(closing, [0, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const onTheWay = new Set(data.kin?.path);
  /** The rest of the family steps back while the relationship is shown. */
  const dim = (id?: string) => (id && onTheWay.has(id) ? 1 : 1 - 0.6 * lit);
  return (
    <Frame props={props} strip={key.length ? <LineKey items={key} say={say} theme={themeOf(props.theme)} tone={themeOf(props.theme).muted} /> : undefined}>
      {(theme) => {
        const col = (k: string) => colorFor(theme, keys, k);
        const root = bySlot.get(1);
        const rootIn = settle((frame - TITLE_FRAMES) / FPS);
        const rootName = fitName(root?.person?.name ?? "", 122, [17, 15, 13]);
        const rings = [];
        for (let g = 1; g <= gens; g++) {
          const start = slotFrame(data, 2 ** g);
          const sweep = interpolate(frame, [start, start + perGen], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (sweep <= 0) continue;
          const count = 2 ** g;
          const span = Math.PI / count;
          const r0 = rRoot + (g - 1) * ring + 4;
          const r1 = r0 + ring - 4;
          for (let i = 0; i < count; i++) {
            const slot = count + i;
            const a0 = Math.PI + i * span;
            const a1 = a0 + span * sweep;
            const node = bySlot.get(slot);
            const isRepeated = !node && repeated.has(slot);
            const isMissing = !node && (missing.has(slot) || isRepeated);
            // an ancestor nobody has recorded yet is an outline that invites, not a box that shouts
            const edge = !node && !isRepeated ? r0 + ring * thin - 4 : r1;
            const dash = lineageDash(node?.parentLineage, node?.parentType ?? undefined);
            if (!node && !isMissing) continue;
            const fill = node?.hidden ? theme.hidden : node?.person ? col(node.person.colorKey ?? "") : theme.missing;
            const mid = (a0 + a0 + span) / 2;
            const rl = (r0 + r1) / 2;
            const tx = cx + rl * Math.cos(mid);
            const ty = cy + rl * Math.sin(mid);
            const deg = (mid * 180) / Math.PI + (g >= 3 ? 0 : 90);
            const label = node?.hidden ? say("private") : node?.person ? node.person.name : isRepeated ? say("already_shown") : "";
            // across the ring near the middle, along the radius further out, on two lines where they fit
            const along = g >= 3;
            const deep = along ? rl * span : ring - 4;
            const sizes = [18, 16, 14, 12, 11].filter((z) => z * 1.25 <= deep);
            const name = fitName(label, along ? ring - 26 : rl * span * 0.88, sizes.length ? sizes : [11], deep >= 2.5 * (sizes[sizes.length - 1] ?? 11) ? 2 : 1);
            rings.push(
              <g key={slot} opacity={sweep * dim(node?.person?.id)}>
                <path
                  d={arcPath(cx, cy, r0, edge, a0, a1)}
                  fill={fill}
                  fillOpacity={node?.person ? 0.85 : 1}
                  stroke={isMissing ? theme.line : theme.background}
                  strokeDasharray={isMissing ? "5 4" : undefined}
                  strokeWidth={2}
                />
                {/* a parent by adoption, step or foster care has a broken inner edge, as in the other charts */}
                {dash ? <path d={`M ${cx + (r0 + 5) * Math.cos(a0)} ${cy + (r0 + 5) * Math.sin(a0)} A ${r0 + 5} ${r0 + 5} 0 0 1 ${cx + (r0 + 5) * Math.cos(a1)} ${cy + (r0 + 5) * Math.sin(a1)}`} fill="none" stroke={theme.background} strokeWidth={4} strokeDasharray={dash} /> : null}
                {sweep > 0.9 && label ? (
                  <text
                    x={tx}
                    y={ty}
                    transform={`rotate(${deg > 90 && deg < 270 && g >= 3 ? deg + 180 : deg} ${tx} ${ty})`}
                    textAnchor="middle"
                    fontSize={name.size}
                    fill={node?.person ? "#fff" : theme.muted}
                    fontWeight={600}
                  >
                    {name.lines.map((l, k) => (
                      <tspan key={k} x={tx} y={ty + name.size * (0.36 + 1.2 * (k - (name.lines.length - 1) / 2))}>
                        {l}
                      </tspan>
                    ))}
                  </text>
                ) : null}
              </g>,
            );
          }
        }
        return (
          <>
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.branding.title}>
              {rings}
              <g transform={`translate(${cx} ${cy}) scale(${rootIn})`}>
                <path d={arcPath(0, 0, 0, rRoot, Math.PI, 2 * Math.PI)} fill={root?.person ? col(root.person.colorKey ?? "") : theme.accent} />
                {rootName.lines.map((l, k) => (
                  <text key={k} y={-28 - (rootName.lines.length - 1 - k) * rootName.size * 1.2} textAnchor="middle" fontSize={rootName.size} fontWeight={700} fill="#fff">
                    {l}
                  </text>
                ))}
                <text y={-10} textAnchor="middle" fontSize={13} fill="#fff">
                  {root?.person?.years ?? ""}
                </text>
              </g>
            </svg>
            <Legend theme={theme} entries={data.legend} colors={col} corner={data.kin ? "bottom-right" : "top-right"} />
            {data.kin ? <Caption text={data.kin.caption} at={closing} theme={theme} place={{ top: 18 }} /> : null}
          </>
        );
      }}
    </Frame>
  );
}
