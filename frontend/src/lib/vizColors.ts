import type { VizPerson } from "../api/types";
import { MATERNAL, PATERNAL, STATUS_COLOUR } from "./familyLines";

/**
 * Colours for villages, branches and the like, always beside a text label. Rust, purple, leaf green
 * and umber are left out: they mean the father's line, the mother's family, living and passed away
 * in every chart (ADR-0050 §2).
 */
export const PALETTE = ["#1d4ed8", "#a16207", "#0e7490", "#be123c", "#475569", "#0369a1", "#b45309", "#a21caf", "#4338ca"];
/** The person at the centre of a chart (the "self" side), in the chart and in its legend. */
export const SELF_COLOR = "#5c1d0c";
export const OTHER_COLOR = "#78716c";
export const HIDDEN_COLOR = "#d6d3d1";
export const MISSING_FILL = "#f5f0e6";

export type ColorBy = "side" | "birthplace" | "village" | "branch" | "completeness" | "living";
export const COLOR_BYS: ColorBy[] = ["side", "birthplace", "village", "branch", "completeness", "living"];

/** Keys whose colour means the same in every chart. */
export const MEANING: Partial<Record<ColorBy, Record<string, string>>> = {
  side: { self: SELF_COLOR, paternal: PATERNAL, maternal: MATERNAL },
  living: STATUS_COLOUR,
};

export function colorKey(p: VizPerson | null | undefined, colorBy: ColorBy, side: string, branchNames: Record<string, string> = {}): string | null {
  if (!p) return null;
  switch (colorBy) {
    case "side":
      return side;
    case "birthplace":
      return p.birth_place?.name ?? "unknown";
    case "village":
      return p.village ?? "unknown";
    case "branch":
      return p.branch_ids?.length ? branchNames[p.branch_ids[0]] ?? "unknown" : "unknown";
    case "completeness": {
      const s = p.completeness?.score ?? 0;
      return s >= 0.8 ? "complete" : s >= 0.4 ? "partial" : "sparse";
    }
    case "living":
      return p.profile_status;
  }
}

export interface Legend {
  entries: { key: string; color: string; count: number }[];
  color: (key: string | null) => string;
}

/**
 * The most frequent keys get palette colours; the rest share "other" (never colour alone).
 * `fixed` keys keep their own colour and always have a legend entry, first.
 */
export function buildLegend(keys: (string | null)[], max = PALETTE.length - 1, fixed: Record<string, string> = {}): Legend {
  const counts = new Map<string, number>();
  for (const k of keys) if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  const pinned = Object.keys(fixed).filter((k) => counts.has(k));
  const sorted = [...counts.entries()].filter(([k]) => !pinned.includes(k)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = new Map([...pinned.map((k) => [k, fixed[k]] as const), ...sorted.slice(0, max).map(([k], i) => [k, PALETTE[i]] as const)]);
  const entries = [...top].map(([key, color]) => ({ key, color, count: counts.get(key)! }));
  const rest = sorted.slice(max).reduce((n, [, c]) => n + c, 0);
  if (rest) entries.push({ key: "__other__", color: OTHER_COLOR, count: rest });
  return { entries, color: (k) => (k ? top.get(k) ?? OTHER_COLOR : HIDDEN_COLOR) };
}

/** "c. 1900" stays "c. 1900", "12 Oct 1950" / "1950-10-12" become "1950" (charts show years). */
export function shortYear(display: string | null | undefined, year: number | null | undefined): string | null {
  if (!display && !year) return null;
  if (!year) return display ?? null;
  const qualifier = display && /^[^\d]/.test(display) ? `${display.split(" ")[0]} ` : "";
  return `${qualifier}${year}`;
}

export function yearsLabel(p: Pick<VizPerson, "birth_display" | "death_display" | "profile_status"> & Partial<Pick<VizPerson, "birth_year" | "death_year">>): string {
  const born = shortYear(p.birth_display, p.birth_year);
  const died = shortYear(p.death_display, p.death_year);
  if (!born && !died) return "";
  if (p.profile_status === "deceased") return `${born ?? "?"}–${died ?? "?"}`;
  return born ? `${born}–` : "";
}
