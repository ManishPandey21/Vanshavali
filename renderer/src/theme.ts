import type { ThemeName } from "./types";

export interface Theme {
  background: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  line: string;
  /** The chosen person's own line and their mother's family (ADR-0049). */
  paternal: string;
  maternal: string;
  /** The double line and ring of a marriage. */
  marriage: string;
  /** The other families' line colours, where the app's own do not suit the background. */
  other: Record<string, string>;
  /** Living, passed away, not recorded: the same meaning in every chart (ADR-0050 §2). */
  living: string;
  deceased: string;
  unknown: string;
  hidden: string;
  missing: string;
  palette: string[];
  fontDisplay: string;
  fontBody: string;
}

// Palettes are distinguishable in light themes; labels always accompany colour (never colour alone).
// Rust, purple, leaf green and umber are kept for the family lines and for living / passed away.
const BASE_PALETTE = ["#1d4ed8", "#a16207", "#0e7490", "#be123c", "#475569", "#0369a1", "#b45309", "#a21caf", "#4338ca", "#57534e"];

export const THEMES: Record<ThemeName, Theme> = {
  heritage: {
    background: "#fbf6ec",
    surface: "#ffffff",
    ink: "#1f1a17",
    muted: "#6b5e55",
    accent: "#9f1239",
    line: "#c9b79c",
    paternal: "#9a3412",
    maternal: "#6d28d9",
    marriage: "#b4441c",
    other: {},
    living: "#22643a",
    deceased: "#6b5a4a",
    unknown: "#756a63",
    hidden: "#d6d3d1",
    missing: "#f5f0e6",
    palette: BASE_PALETTE,
    fontDisplay: "'Noto Serif', 'Noto Serif Devanagari', serif",
    fontBody: "'Noto Sans', 'Noto Sans Devanagari', Arial, sans-serif",
  },
  dusk: {
    background: "#1c1917",
    surface: "#292524",
    ink: "#fafaf9",
    muted: "#d6d3d1",
    accent: "#fbbf24",
    line: "#57534e",
    paternal: "#fb923c",
    maternal: "#c4b5fd",
    marriage: "#f59e7a",
    other: { "#0f766e": "#5eead4", "#4d7c0f": "#bef264", "#a16207": "#fde047", "#475569": "#cbd5e1", "#9c8667": "#d6c3a3" },
    living: "#4ade80",
    deceased: "#c4ac94",
    unknown: "#a8a29e",
    hidden: "#44403c",
    missing: "#1c1917",
    palette: ["#60a5fa", "#facc15", "#22d3ee", "#fb7185", "#cbd5e1", "#38bdf8", "#fdba74", "#f0abfc", "#818cf8", "#e7e5e4"],
    fontDisplay: "'Noto Serif', 'Noto Serif Devanagari', serif",
    fontBody: "'Noto Sans', 'Noto Sans Devanagari', Arial, sans-serif",
  },
  minimal: {
    background: "#ffffff",
    surface: "#f8fafc",
    ink: "#0f172a",
    muted: "#475569",
    accent: "#0f172a",
    line: "#cbd5e1",
    paternal: "#9a3412",
    maternal: "#6d28d9",
    marriage: "#b4441c",
    other: {},
    living: "#22643a",
    deceased: "#6b5a4a",
    unknown: "#756a63",
    hidden: "#e2e8f0",
    missing: "#ffffff",
    palette: BASE_PALETTE,
    fontDisplay: "'Noto Sans', 'Noto Sans Devanagari', Arial, sans-serif",
    fontBody: "'Noto Sans', 'Noto Sans Devanagari', Arial, sans-serif",
  },
};

export function themeOf(name: ThemeName | undefined): Theme {
  return THEMES[name ?? "heritage"] ?? THEMES.heritage;
}

const MEANING = ["paternal", "maternal", "living", "deceased", "unknown"] as const;

/** One source for a chart and its legend: the root ("self") keeps the accent, sides and status their one colour. */
export function colorFor(theme: Theme, legendKeys: string[], key: string | null | undefined): string {
  if (!key) return theme.hidden;
  if (key === "self") return theme.accent;
  const fixed = MEANING.find((m) => m === key);
  if (fixed) return theme[fixed];
  const i = legendKeys.indexOf(key);
  return theme.palette[(i >= 0 ? i : legendKeys.length) % theme.palette.length];
}
