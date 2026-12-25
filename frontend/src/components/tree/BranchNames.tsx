import { useTranslation } from "react-i18next";
import { memo, useMemo } from "react";
import type { FamilyLines } from "../../lib/familyLines";
import { NODE_H, NODE_W, type Layout } from "../../lib/treeLayout";
import { clipText, textWidth } from "../../lib/cardText";

const FONT = 13;
const HEIGHT = 24;
const MOST = 14;

/**
 * Zoomed far out, people are dots and each branch says whose it is: the couple it starts with, as
 * recorded (audit item 9). Nothing is guessed from a name. The largest branches come first, and a
 * label is left out where it would cover another. A tap goes to that branch.
 */
export const BranchNames = memo(function BranchNames({ layout, lines, view, size, onGo }: {
  layout: Layout;
  lines: FamilyLines;
  view: { x: number; y: number; k: number };
  size: { w: number; h: number };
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

  const placed: { key: string; id: string; text: string; x: number; y: number; w: number; colour: string }[] = [];
  for (const b of branches) {
    if (placed.length >= MOST) break;
    const room = Math.min(280, size.w - 16);
    const text = clipText(b.names.join(t("identity.and")), room - 20, FONT, 600);
    const w = textWidth(text, FONT, 600) + 20;
    const mid = ((b.at[0].x + b.at[b.at.length - 1].x + NODE_W) / 2) * view.k + view.x;
    const top = b.at[0].y * view.k + view.y;
    if (mid < 0 || mid > size.w || top + NODE_H * view.k < 0 || top > size.h) continue;
    const x = Math.min(size.w - w - 4, Math.max(4, mid - w / 2));
    const y = Math.max(4, top - HEIGHT - 3);
    if (placed.some((o) => x < o.x + o.w + 6 && o.x < x + w + 6 && y < o.y + HEIGHT + 4 && o.y < y + HEIGHT + 4)) continue;
    placed.push({ key: b.at.map((n) => n.node.id).join("|"), id: b.id, text, x, y, w, colour: b.colour });
  }
  return (
    <g aria-hidden data-branch-names>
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
