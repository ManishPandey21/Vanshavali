import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { CARD_W, arrange, familyKey, parentGroups } from "../familyEngine";
import { Frame, truncate } from "../components";
import type { Theme } from "../theme";
import { FPS, OUTRO_SECONDS, TITLE_FRAMES } from "../timing";
import type { FamilyTreePayload, RenderProps, TreeNode } from "../types";

const W = 1280;
const H = 720;

const CARD_H = 50;
interface Placed {
  node: TreeNode;
  x: number;
  y: number;
  order: number;
}
/** One family's lines: a tie or marriage line, then one line down to a bar shared by the children. */
interface FamilyLine {
  key: string;
  d: string;
  order: number;
  /** Whose family it is, for the colour (ADR-0049). */
  of: "father" | "mother" | "other";
}

/** The family a person is born into: up through the father, or the mother where only she is recorded. */
export function birthLine(data: FamilyTreePayload): (id: string) => string {
  const sex = new Map(data.nodes.map((n) => [n.id, n.sex]));
  return (id) => {
    const seen = new Set<string>();
    for (let at = id; ; ) {
      seen.add(at);
      const ups = data.edges.filter((e) => e.target === at && sex.has(e.source) && !seen.has(e.source)).map((e) => e.source);
      if (!ups.length) return at;
      at = ups.find((p) => sex.get(p) === "male") ?? ups.find((p) => sex.get(p) === "female") ?? ups[0];
    }
  };
}

/**
 * The same arrangement as the charts in the app (ADR-0048): partners side by side, one line per
 * family, a double line only for a recorded marriage. Scaled to fit the picture.
 */
export function layoutTree(data: FamilyTreePayload): { placed: Placed[]; lines: FamilyLine[]; cardW: number } {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const edges = data.edges.filter((e) => byId.has(e.source) && byId.has(e.target)).map((e) => ({ ...e, kind: "" }));
  const unions = data.unions.filter((u) => byId.has(u.a) && byId.has(u.b)).map((u) => [u.a, u.b] as const);
  const born = (n: TreeNode) => Number(/\d{4}/.exec(n.person?.years ?? "")?.[0]) || null;
  const { x, width, corridors } = arrange(data.nodes.map((n) => ({ id: n.id, gen: n.generation, year: born(n), sex: n.sex })), edges, unions);
  const gens = data.nodes.map((n) => n.generation);
  const minG = Math.min(...gens, 0);
  const rows = Math.max(...gens, 0) - minG + 1;
  const k = Math.min(0.87, (W - 80) / width);
  const left = (W - width * k) / 2;
  const rowH = Math.min(140, (H - 140) / Math.max(1, rows));
  const cardW = CARD_W * k;
  const rowY = (g: number) => 70 + (g - minG) * rowH;
  // drawn from the starting person outwards
  const order = [...data.nodes].sort((p, q) => Math.abs(p.generation) - Math.abs(q.generation) || x.get(p.id)! - x.get(q.id)!);
  const placed = order.map((node, i) => ({ node, x: left + x.get(node.id)! * k, y: rowY(node.generation), order: i }));
  const at = new Map(placed.map((p) => [p.node.id, p]));

  const married = new Set(unions.map(([a, b]) => familyKey([a, b])));
  const facts = new Map<string, typeof edges>();
  for (const e of edges) if (byId.get(e.source)!.generation < byId.get(e.target)!.generation) facts.set(e.target, [...(facts.get(e.target) ?? []), e]);
  const families = new Map<string, { parents: string[]; children: string[] }>();
  for (const [child, mine] of facts) {
    for (const row of new Set(mine.map((e) => byId.get(e.source)!.generation))) {
      for (const g of parentGroups(mine.filter((e) => byId.get(e.source)!.generation === row), (a, b) => married.has(familyKey([a, b])))) {
        const parents = g.map((e) => e.source);
        const f = families.get(familyKey(parents)) ?? { parents, children: [] };
        f.children.push(child);
        families.set(familyKey(parents), f);
      }
    }
  }
  const lines: FamilyLine[] = [];
  const line = birthLine(data);
  const rootParents = data.edges.filter((e) => e.target === data.rootId && byId.has(e.source)).map((e) => e.source);
  const mother = rootParents.find((p) => byId.get(p)!.sex === "female");
  const onlyMother = !!mother && rootParents.every((p) => p === mother);
  const whose = (id: string): FamilyLine["of"] => (line(id) === line(data.rootId) ? (onlyMother ? "mother" : "father") : mother && line(id) === line(mother) ? "mother" : "other");
  const bars = new Map<number, { lo: number; hi: number; lane: number }[]>();
  const side = (ids: string[]) => ids.map((id) => at.get(id)!).sort((a, b) => a.x - b.x);
  const between = (a: Placed, b: Placed) => !placed.some((p) => p.y === a.y && p.x > a.x && p.x < b.x);
  const inOrder = [...families].sort(([, a], [, b]) => side(a.parents)[0].x - side(b.parents)[0].x);
  for (const [key, f] of inOrder) {
    const [l, r] = side(f.parents);
    const beside = r && between(l, r);
    let from = beside ? (l.x + cardW + r.x) / 2 : l.x + cardW / 2;
    let y = beside ? l.y + CARD_H / 2 : l.y + CARD_H;
    let d = beside && !married.has(key) ? `M ${l.x + cardW} ${y} H ${r.x} ` : "";
    const last = Math.max(...f.children.map((c) => byId.get(c)!.generation));
    for (let g = l.node.generation + 1; g <= last; g++) {
      const drops = f.children.filter((c) => byId.get(c)!.generation === g).map((c) => at.get(c)!.x + cardW / 2);
      const on = corridors.get(key)?.get(g);
      const through = g < last ? (on === undefined ? from : left + on * k) : null;
      const xs = [from, ...drops, ...(through === null ? [] : [through])];
      const lo = Math.min(...xs), hi = Math.max(...xs);
      const row = bars.get(g) ?? [];
      let lane = 0;
      while (row.some((b) => b.lane === lane && b.lo - 4 < hi && lo - 4 < b.hi)) lane++;
      row.push({ lo, hi, lane });
      bars.set(g, row);
      const gap = rowH - CARD_H;
      const bar = rowY(g) - gap / 2 + ((lane + 1) >> 1) * (lane % 2 ? 1 : -1) * Math.min(6, gap / 8);
      d += `M ${from} ${y} V ${bar} M ${lo} ${bar} H ${hi} ` + drops.map((c) => `M ${c} ${bar} V ${rowY(g)} `).join("");
      if (through !== null) {
        from = through;
        y = bar;
      }
    }
    lines.push({ key, of: whose(f.children[0]), d: d.trim(), order: Math.max(...f.parents.map((p) => at.get(p)!.order), ...f.children.map((c) => at.get(c)!.order)) });
  }
  return { placed, lines, cardW };
}

/** The one status mark (ADR-0050 §2): solid = living, broken = passed away, outline = not recorded. */
function StatusBar({ status, theme }: { status: "living" | "deceased" | "unknown"; theme: Theme }) {
  const [y, h] = [8, CARD_H - 16];
  if (status === "unknown") return <rect x={4} y={y} width={3} height={h} rx={1.5} fill="none" stroke={theme.unknown} strokeWidth={1} />;
  return <line x1={5.5} x2={5.5} y1={y} y2={y + h} stroke={theme[status]} strokeWidth={3.5} strokeDasharray={status === "deceased" ? "5 4" : undefined} />;
}

export function FamilyTree(props: RenderProps) {
  const data = props.data as FamilyTreePayload;
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { placed, lines, cardW } = layoutTree(data);
  const at = new Map(placed.map((p) => [p.node.id, p]));
  const span = durationInFrames - TITLE_FRAMES - OUTRO_SECONDS * FPS - 20;
  const step = span / Math.max(1, placed.length);
  return (
    <Frame props={props}>
      {(theme) => (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.branding.title}>
          {lines.map((l) => {
            const t = interpolate(frame, [TITLE_FRAMES + l.order * step, TITLE_FRAMES + l.order * step + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            return <path key={l.key} d={l.d} fill="none" stroke={{ father: theme.paternal, mother: theme.maternal, other: theme.muted }[l.of]} strokeWidth={2} opacity={t} />;
          })}
          {data.unions.map((u) => {
            const a = at.get(u.a);
            const b = at.get(u.b);
            if (!a || !b) return null;
            const t = interpolate(frame, [TITLE_FRAMES + Math.max(a.order, b.order) * step, TITLE_FRAMES + Math.max(a.order, b.order) * step + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            const [l, r] = a.x < b.x ? [a, b] : [b, a];
            const beside = l.y === r.y && !placed.some((p) => p.y === l.y && p.x > l.x && p.x < r.x);
            // partners who cannot stand together are joined over the cards between them
            const [x1, x2] = beside ? [l.x + cardW, r.x] : [l.x + cardW * 0.75, r.x + cardW * 0.25];
            const d = beside ? `M ${x1} ${l.y + CARD_H / 2} H ${x2}` : `M ${x1} ${l.y} V ${Math.min(l.y, r.y) - 8} H ${x2} V ${r.y}`;
            return (
              <g key={`u-${u.a}-${u.b}`} fill="none" opacity={t}>
                <path d={d} stroke={theme.accent} strokeWidth={6} />
                <path d={d} stroke={theme.background} strokeWidth={2.5} />
              </g>
            );
          })}
          {placed.map((p) => {
            const start = TITLE_FRAMES + p.order * step;
            const t = interpolate(frame, [start, start + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            const isRoot = p.node.id === data.rootId;
            const name = p.node.hidden ? "Private" : p.node.person?.name ?? "";
            return (
              <g key={p.node.id} opacity={t} transform={`translate(${p.x} ${p.y + (1 - t) * 12})`}>
                <rect width={cardW} height={CARD_H} rx={8} fill={p.node.hidden ? theme.hidden : theme.surface} stroke={isRoot ? theme.accent : theme.line} strokeWidth={isRoot ? 3 : 1.5} />
                {p.node.person?.status ? <StatusBar status={p.node.person.status} theme={theme} /> : null}
                <text x={12} y={21} fontSize={cardW < 100 ? 11 : 14} fontWeight={600} fill={theme.ink}>
                  {truncate(name, Math.max(4, Math.floor((cardW - 16) / (cardW < 100 ? 6.2 : 8))))}
                </text>
                <text x={12} y={39} fontSize={11} fill={theme.muted}>
                  {p.node.person?.years ?? ""}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </Frame>
  );
}
