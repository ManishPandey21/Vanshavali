/**
 * A family tree of only the ancestors a family knows, without empty places. Slot n's parents are 2n+1
 * and 2n+2, as in the poster (cards.ts). Shared by the wall tree and the charts of the family book.
 */
/** Names side by side on the wall tree before they become too small. */
export const WALL_COLUMNS = 16;
export interface KnownNode {
  slot: number;
  generation: number;
  /** middle of the box, counted in columns from the left edge */
  column: number;
  /** slots of the parents that are drawn */
  parents: number[];
}
export interface KnownTree {
  generations: number;
  columns: number;
  nodes: KnownNode[];
  /** for each generation, how many columns a box may take without touching the next one */
  room: number[];
}

/** The tree of the slots, with the oldest generations left out while it is wider than `widest` columns or taller than `tallest`. */
export function knownTree(slots: readonly unknown[], widest: number, tallest: number): KnownTree {
  let tree = lay(slots, Math.min(tallest, Math.max(1, Math.ceil(Math.log2(slots.length + 1)))));
  while (tree.columns > widest && tree.generations > 1) tree = lay(slots, tree.generations - 1);
  return tree;
}

function lay(slots: readonly unknown[], limit: number): KnownTree {
  const nodes: KnownNode[] = [];
  let columns = 0;
  const place = (slot: number, generation: number): number => {
    const parents = generation + 1 < limit ? [2 * slot + 1, 2 * slot + 2].filter((s) => slots[s]) : [];
    const above = parents.map((s) => place(s, generation + 1));
    const column = above.length ? above.reduce((a, b) => a + b, 0) / above.length : columns++ + 0.5;
    nodes.push({ slot, generation, column, parents });
    return column;
  };
  place(0, 0);
  const generations = Math.max(...nodes.map((n) => n.generation)) + 1;
  const room = Array.from({ length: generations }, (_, g) => {
    const row = nodes.filter((n) => n.generation === g).map((n) => n.column);
    // to the neighbours, and twice the way to the edge of the sheet
    return Math.min(...row.map((x) => 2 * Math.min(x, columns - x)), ...row.slice(1).map((x, i) => x - row[i]!));
  });
  return { generations, columns, nodes: nodes.sort((a, b) => a.slot - b.slot), room };
}

/** The slots of one ancestor and everyone above them. */
export function slotsAbove<T>(slots: readonly (T | null)[], from: number): (T | null)[] {
  const out: (T | null)[] = [];
  for (let first = from, wide = 1; first < slots.length; first = 2 * first + 1, wide *= 2) for (let i = 0; i < wide; i++) out.push(slots[first + i] ?? null);
  return out;
}
