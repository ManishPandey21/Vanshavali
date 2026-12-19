import { H_GAP, NODE_W, type Layout } from "./treeLayout";

export type CardPositions = Record<string, { x: number; y: number }>;

/** Save a complete rigid block, including the selected member's offset within it. */
export function moveFamilyBlock(layout: Layout, positions: CardPositions, id: string, x: number): CardPositions {
  const ids = layout.blocks?.find((b) => b.includes(id)) ?? [id];
  const selected = layout.nodes.get(id);
  if (!selected) return positions;
  const dx = x - selected.x;
  return { ...positions, ...Object.fromEntries(ids.map((member) => {
    const n = layout.nodes.get(member)!;
    return [member, { x: n.x + dx, y: n.y }];
  })) };
}

/** Reorder blocks only inside their original component/row footprint (ADR-0038).
 * Stored coordinates are preferences, never permission to change rank or overlap cards.
 */
export function arrangeFamilyLayout(base: Layout, positions: CardPositions): Layout {
  if (!Object.keys(positions).length || !base.blocks) return base;
  const nodes = new Map(base.nodes);
  const componentOf = new Map<string, number>();
  for (const n of base.nodes.values()) {
    const group = base.groups?.find((g) => n.x >= g.x && n.x + NODE_W <= g.x + g.width && n.y >= g.y && n.y < g.y + g.height);
    componentOf.set(n.node.id, group?.index ?? 0);
  }
  const rows = new Map<string, { ids: readonly string[]; x: number; wanted: number; width: number }[]>();
  for (const ids of base.blocks) {
    const first = base.nodes.get(ids[0])!;
    const width = base.nodes.get(ids[ids.length - 1])!.x - first.x + NODE_W;
    const preferred = ids.find((id) => positions[id]);
    const wanted = preferred ? positions[preferred].x - (base.nodes.get(preferred)!.x - first.x) : first.x;
    const key = `${componentOf.get(first.node.id)}:${first.y}`;
    const row = rows.get(key) ?? [];
    row.push({ ids, x: first.x, wanted, width });
    rows.set(key, row);
  }
  for (const row of rows.values()) {
    if (!row.some((b) => b.ids.some((id) => positions[id]))) continue;
    const left = Math.min(...row.map((b) => b.x));
    const right = Math.max(...row.map((b) => b.x + b.width));
    row.sort((a, b) => a.wanted - b.wanted || a.x - b.x);
    let remaining = row.reduce((s, b) => s + b.width, 0) + H_GAP * (row.length - 1);
    let cursor = left;
    for (const block of row) {
      const x = Math.max(cursor, Math.min(block.wanted, right - remaining));
      for (const id of block.ids) {
        const n = base.nodes.get(id)!;
        nodes.set(id, { ...n, x: x + n.x - block.x });
      }
      cursor = x + block.width + H_GAP;
      remaining -= block.width + H_GAP;
    }
  }
  const visualRows = new Map<number, string[]>();
  for (const n of nodes.values()) {
    const row = visualRows.get(n.y) ?? [];
    row.push(n.node.id);
    visualRows.set(n.y, row);
  }
  for (const ids of visualRows.values()) ids.sort((a, b) => nodes.get(a)!.x - nodes.get(b)!.x || a.localeCompare(b));
  return { ...base, nodes, rows: visualRows };
}
