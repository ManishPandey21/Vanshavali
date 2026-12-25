import { useTranslation } from "react-i18next";
import { memo, useMemo } from "react";
import type { FamilyLines } from "../../lib/familyLines";
import { NODE_H, NODE_W, type Layout } from "../../lib/treeLayout";
import { clipText, textWidth } from "../../lib/cardText";

const FONT = 13;
const HEIGHT = 24;
const MOST = 14;
/** The chart in squares of this many pixels, to look up quickly what is already taken. */
const CELL = 3;
type Box = { x: number; y: number; w: number; h: number };

/** Which parts of the screen hold a card or a name. Asking costs the same for ten people or ten thousand. */
function occupancy(size: { w: number; h: number }) {
  const cols = Math.ceil(size.w / CELL) + 1, rows = Math.ceil(size.h / CELL) + 1;
  const taken = new Uint8Array(cols * rows);
  // what is taken counts every square it touches, so that rounding never lets a name onto the edge of a card
  const cells = (b: Box, from: (n: number) => number, to: (n: number) => number, visit: (i: number) => boolean | void) => {
    const x0 = Math.max(0, from(b.x / CELL)), x1 = Math.min(cols, Math.max(x0 + 1, to((b.x + b.w) / CELL)));
    const y0 = Math.max(0, from(b.y / CELL)), y1 = Math.min(rows, Math.max(y0 + 1, to((b.y + b.h) / CELL)));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (visit(y * cols + x)) return true;
    return false;
  };
  return {
    take: (b: Box) => void cells(b, Math.floor, Math.ceil, (i) => void (taken[i] = 1)),
    free: (b: Box) => !cells(b, Math.round, Math.round, (i) => taken[i] === 1),
  };
}

/**
 * Zoomed far out, people are dots and each branch says whose it is: the couple it starts with, as
 * recorded (audit item 9). Nothing is guessed from a name. The largest branches come first. A name
 * never covers a card, another name or a control: where there is no room between the generations it
 * stands in the open space above or below, with a thin line to its couple. A tap goes to that branch.
 */
export const BranchNames = memo(function BranchNames({ layout, lines, view, size, covered, onGo }: {
  layout: Layout;
  lines: FamilyLines;
  view: { x: number; y: number; k: number };
  size: { w: number; h: number };
  /** The corners under the chart's controls. */
  covered: readonly Box[];
  onGo: (id: string) => void;
}) {
  const { t } = useTranslation();
  /** Each couple or parent with children, and how many people come down from them. */
  const branches = useMemo(() => {
    const kids = new Map<string, string[]>();
    for (const e of layout.edges) kids.set(e.source, [...(kids.get(e.source) ?? []), e.target]);
    const heads = lines.units.map((u) => {
      const seen = new Set(u.children.map((c) => c.id));
      for (const id of seen) for (const k of kids.get(id) ?? []) seen.add(k);
      const at = u.parents.flatMap((id) => layout.nodes.get(id) ?? []).sort((a, b) => a.x - b.x);
      return { id: u.parents[0], colour: u.colour, below: seen.size, names: at.flatMap((n) => n.node.person?.display_name ?? []), at };
    });
    return heads.filter((h) => h.names.length && h.at.length).sort((a, b) => b.below - a.below || a.at[0].y - b.at[0].y);
  }, [layout, lines]);

  const placed: { key: string; id: string; text: string; x: number; y: number; w: number; colour: string; line?: { x: number; from: number; to: number } }[] = [];
  const space = occupancy(size);
  const cardW = NODE_W * view.k, cardH = NODE_H * view.k;
  for (const n of layout.nodes.values()) {
    const x = n.x * view.k + view.x, y = n.y * view.k + view.y;
    if (x + cardW > 0 && x < size.w && y + cardH > 0 && y < size.h) space.take({ x, y, w: cardW, h: cardH });
  }
  covered.forEach(space.take);
  for (const b of branches) {
    if (placed.length >= MOST) break;
    const room = Math.min(280, size.w - 16);
    const text = clipText(b.names.join(t("identity.and")), room - 20, FONT, 600);
    const w = textWidth(text, FONT, 600) + 20;
    const mid = ((b.at[0].x + b.at[b.at.length - 1].x + NODE_W) / 2) * view.k + view.x;
    const top = b.at[0].y * view.k + view.y;
    if (mid < 0 || mid > size.w || top + cardH < 0 || top > size.h) continue;
    const x = Math.min(size.w - w - 4, Math.max(4, mid - w / 2));
    const natural = top - HEIGHT - 6;
    const line = (y: number) => (y + HEIGHT < top ? { x: mid, from: y + HEIGHT, to: top } : { x: mid, from: top + cardH, to: y });
    const fits = (y: number) => {
      if (y < 4 || y > size.h - HEIGHT - 4 || !space.free({ x: x - 2, y: y - 2, w: w + 4, h: HEIGHT + 4 })) return false;
      const l = line(y);
      return !placed.some((o) => l.x > o.x - 4 && l.x < o.x + o.w + 4 && l.from < o.y + HEIGHT && l.to > o.y);
    };
    let y: number | undefined = fits(natural) ? natural : undefined;
    for (let step = 4; y === undefined && step < size.h; step += 4) y = [natural - step, top + cardH + step].find(fits);
    if (y === undefined) continue;
    space.take({ x: x - 5, y: y - 3, w: w + 10, h: HEIGHT + 6 });
    const l = Math.abs(y - natural) > 3 ? line(y) : undefined;
    if (l) space.take({ x: l.x - 3, y: l.from, w: 6, h: l.to - l.from });
    placed.push({ key: b.at.map((n) => n.node.id).join("|"), id: b.id, text, x, y, w, colour: b.colour, line: l });
  }
  return (
    <g aria-hidden data-branch-names>
      {placed.map((p) => p.line && <path key={p.key} d={`M${p.line.x},${p.line.from}V${p.line.to}`} stroke={p.colour} strokeWidth={1} strokeDasharray="2 2" />)}
      {placed.map((p) => (
        <g key={p.key} transform={`translate(${p.x},${p.y})`} className="cursor-pointer" onClick={() => onGo(p.id)}>
          <rect width={p.w} height={HEIGHT} rx={HEIGHT / 2} fill="#fffdf8" stroke={p.colour} strokeWidth={1.5} />
          <text x={p.w / 2} y={16.5} fontSize={FONT} fontWeight={600} textAnchor="middle" fill="#231a12">
            {p.text}
          </text>
        </g>
      ))}
    </g>
  );
});
