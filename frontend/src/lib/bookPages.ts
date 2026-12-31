import type { BookChapter, BookEntry } from "./familyBook";
import { fanPlan, linesBeyond, type AncestorLine } from "./colourFan";
import { knownTree, slotsAbove, type KnownTree } from "./knownTree";
import type { PosterPerson } from "./cards";

/** The page plan of the ivory and gold family books: what stands on which sheet of A4 paper. */
export type BookPage =
  | { kind: "cover" }
  | { kind: "contents" }
  | { kind: "chart"; name: string; slots: (PosterPerson | null)[]; tree: KnownTree }
  | { kind: "circle"; name: string; slots: (PosterPerson | null)[]; rings: number; lines: AncestorLine[] }
  | { kind: "register"; from: number; to: number; people: number; entries: Listed[]; full: boolean }
  | { kind: "index"; rows: IndexRow[] }
  | { kind: "fan" }
  | { kind: "memory" }
  | { kind: "back" };
export type Listed = BookEntry & { generation: number };
export interface IndexRow {
  name: string;
  /** a husband, wife or parent, when two people have the same name */
  also: string | null;
  page: number;
}
export interface Register {
  from: number;
  to: number;
  entries: Listed[];
}

const CHART = { widest: 6, tallest: 8 };
/** People on one page of the index, in two columns. */
export const INDEX_ROWS = 56;

/** One part for each generation, by name; the first few, often very small, share one part. */
export function registerParts(chapters: BookChapter[], locale?: string): Register[] {
  const parts: Register[] = [];
  let opening = true;
  for (const c of chapters) {
    const entries = [...c.entries].sort((a, b) => a.person.display_name.localeCompare(b.person.display_name, locale)).map((e) => ({ ...e, generation: c.generation }));
    const last = parts[parts.length - 1];
    if (opening && last && last.entries.length + entries.length <= 6) {
      last.to = c.generation;
      last.entries.push(...entries);
    } else {
      opening = parts.length === 0;
      parts.push({ from: c.generation, to: c.generation, entries });
    }
  }
  return parts;
}

/** Splits entries of these heights over as few pages as possible, about equally full. Returns how many go on each. */
export function paginate(heights: number[], room: number): number[] {
  const fill = (cap: number) => {
    const pages: number[] = [];
    let used = Infinity;
    for (const h of heights) {
      if (used + h > cap) {
        pages.push(0);
        used = 0;
      }
      pages[pages.length - 1]! += 1;
      used += h;
    }
    return pages;
  };
  const best = fill(room);
  let [low, high] = [0, room];
  for (let i = 0; i < 20; i++) {
    const cap = (low + high) / 2;
    if (fill(cap).length > best.length) low = cap;
    else high = cap;
  }
  return fill(high);
}

/** The person's own tree of four generations, then each parent's line where it goes further back. */
export function bookCharts(slots: (PosterPerson | null)[]) {
  const own = knownTree(slots, CHART.widest, 4);
  if (own.generations < 2) return [];
  const pages = [{ kind: "chart" as const, name: slots[0]!.name, slots, tree: own }];
  for (const parent of [1, 2]) {
    const line = slotsAbove(slots, parent);
    if (!line[0]) continue;
    const tree = knownTree(line, CHART.widest, CHART.tallest);
    if (tree.generations + 1 > own.generations) pages.push({ kind: "chart", name: line[0].name, slots: line, tree });
  }
  return pages;
}

/** For the colour edition: the person's circle of five generations, then each parent's where the line goes further back. */
export function bookCircles(slots: (PosterPerson | null)[]) {
  if (!slots[1] && !slots[2]) return [];
  const page = (own: (PosterPerson | null)[]) => {
    const { rings } = fanPlan("circle", own, 5);
    return { kind: "circle" as const, name: own[0]!.name, slots: own, rings, lines: linesBeyond(own, rings) };
  };
  const first = page(slots);
  const parents = [1, 2].map((s) => slotsAbove(slots, s)).filter((own) => own[0] && own.slice(2 ** (first.rings - 1) - 1).some(Boolean));
  // the names below the first circle are the ones the next circles show
  return [parents.length ? { ...first, lines: [] } : first, ...parents.map(page)];
}

/** All pages in order. `heights` holds each register entry's height, part by part, in the same unit as `room`. */
export function bookPages(slots: (PosterPerson | null)[], parts: Register[], heights: number[][], room: number, locale?: string, circles = false): BookPage[] {
  const pages: BookPage[] = [{ kind: "cover" }, { kind: "contents" }, ...(circles ? bookCircles(slots) : bookCharts(slots))];
  const rows: IndexRow[] = [];
  parts.forEach((part, p) => {
    let at = 0;
    for (const n of paginate(heights[p]!, room)) {
      const entries = part.entries.slice(at, at + n);
      const used = heights[p]!.slice(at, at + n).reduce((a, b) => a + b, 0);
      pages.push({ kind: "register", from: part.from, to: part.to, people: part.entries.length, entries, full: used > room * 0.6 });
      for (const e of entries) rows.push({ name: e.person.display_name, also: e.partners[0] ?? e.parents[0] ?? null, page: pages.length });
      at += n;
    }
  });
  const count = new Map<string, number>();
  for (const r of rows) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  const sorted = rows.map((r) => (count.get(r.name)! > 1 ? r : { ...r, also: null })).sort((a, b) => a.name.localeCompare(b.name, locale) || a.page - b.page);
  for (let i = 0; i < sorted.length; i += INDEX_ROWS) pages.push({ kind: "index", rows: sorted.slice(i, i + INDEX_ROWS) });
  pages.push({ kind: "fan" }, { kind: "memory" });
  // a bound or stapled book is made of folded sheets, four pages each
  while ((pages.length + 1) % 4) pages.push({ kind: "memory" });
  pages.push({ kind: "back" });
  return pages;
}
