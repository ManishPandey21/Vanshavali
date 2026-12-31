import { slotsAbove } from "./knownTree";
import type { PosterPerson } from "./cards";

/**
 * The colour fans: the person in the middle and a ring for each generation, the father's side green
 * on the left, the mother's side terracotta on the right. They are described as plain shapes, so that
 * the poster (canvas) and the family book (SVG, sharp in print) show the same drawing.
 */
export type FanKind = "half" | "wide" | "circle";
export type Face = "title" | "serif" | "sans";
export type FanShape =
  | { kind: "path"; d: string; fill?: string; stroke?: string; width?: number }
  | { kind: "text"; text: string; x: number; y: number; turn: number; size: number; face: Face; italic?: boolean; spaced?: boolean; fill: string };
/** Width of a text at size 100. */
export type Measure = (text: string, face: Face, italic: boolean) => number;

export const FAN_PAPER = "#fcfbf6";
export const FAN_INK = "#172f33";
export const FAN_GOLD = "#8f6128";
const LINE = "#ab7a3c";
const LIGHT = "#e9c983";
/** Faces that come with the fans; Indic letters fall back to the app's own. */
export const FAN_FACES: Record<Face, string> = {
  title: '"Bodoni Moda", "Noto Serif", "Noto Serif Devanagari", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Telugu", serif',
  serif: '"Libre Baskerville", "Noto Serif", "Noto Serif Devanagari", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Telugu", serif',
  sans: '"Noto Sans", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Telugu", sans-serif',
};
/** Wide capitals and slanted letters suit Latin script only. */
export const isLatin = (s: string) => /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u.test(s);

/** Where the fan stands on its sheet, in units of a 1800 or 1200 wide drawing. */
const PLACE = {
  half: { w: 1800, h: 1200, cx: 900, cy: 981, span: 180, inner: 196, outer: 738 },
  wide: { w: 1800, h: 1200, cx: 900, cy: 773, span: 240, inner: 151, outer: 678 },
  circle: { w: 1200, h: 1200, cx: 600, cy: 607, span: 360, inner: 100, outer: 445 },
} as const;
export const fanSheet = (kind: FanKind) => PLACE[kind];

/** For each ring after the person: the father's side, then the mother's, in two shades each. */
const FILLS = [
  ["#1f5856", "#1f5856", "#874136", "#874136"],
  ["#527b70", "#487368", "#ab5e42", "#a25242"],
  ["#c3d8cc", "#aecbbe", "#f1d5bf", "#e8c3a7"],
  ["#d9e7dd", "#cbdfd4", "#f7e4d4", "#f2d8c4"],
  ["#e6efe7", "#dce9e0", "#faeee2", "#f6e5d6"],
] as const;
const EMPTY = [["#e4ebe3", "#f2e6d9"], ["#eef1ea", "#f8eee2"]] as const;

export interface AncestorLine {
  /** the last person shown in the fan, whose ancestors these are */
  of: string;
  /** a single step can be named: the father, the mother or both parents */
  as: "father" | "mother" | "parents" | "ancestors";
  /** one entry for each generation further back */
  steps: string[];
}

/** Known ancestors of the outermost ring, who no longer fit into the fan. */
export function linesBeyond(slots: readonly (PosterPerson | null)[], rings: number): AncestorLine[] {
  const lines: AncestorLine[] = [];
  for (let s = 2 ** (rings - 1) - 1; s < 2 ** rings - 1; s++) {
    const last = slots[s];
    if (!last) continue;
    const above = slotsAbove(slots, s);
    const steps: string[] = [];
    for (let first = 1; first < above.length; first = 2 * first + 1) {
      const names = above.slice(first, 2 * first + 1).filter((p) => p !== null);
      if (!names.length) break;
      steps.push(names.map((p) => p.name).join(" & "));
    }
    if (steps.length) lines.push({ of: last.name, as: steps.length > 1 ? "ancestors" : above[1] && above[2] ? "parents" : above[1] ? "father" : "mother", steps });
  }
  return lines;
}

/**
 * How many rings to draw. The half circle keeps four and names older ancestors below it, as long as
 * there are at most three such lines; more of them become rings.
 */
export function fanPlan(kind: FanKind, slots: readonly (PosterPerson | null)[], most = 6): { rings: number; lines: AncestorLine[] } {
  const known = Math.max(4, Math.ceil(Math.log2(slots.length + 1)));
  if (kind !== "half") return { rings: Math.min(known, most), lines: [] };
  for (let rings = 4; rings < Math.min(known, most); rings++) {
    const lines = linesBeyond(slots, rings);
    if (lines.length <= 3) return { rings, lines };
  }
  const rings = Math.min(known, most);
  const lines = linesBeyond(slots, rings);
  return { rings, lines: lines.length <= 3 ? lines : [] };
}

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
const n = (x: number) => Math.round(x * 100) / 100;

function star(x: number, y: number, r: number, turn = 0) {
  const p = Array.from({ length: 8 }, (_, i) => {
    const a = ((i * 45 + turn) * Math.PI) / 180;
    const q = i % 2 ? r * 0.2 : r;
    return `${n(x + Math.sin(a) * q)} ${n(y - Math.cos(a) * q)}`;
  });
  return `M${p.join("L")}Z`;
}

/** Two olive twigs, for a place where nobody is known yet. `size` is half its width. */
function sprig(x: number, y: number, size: number, turn: number) {
  const t = (turn * Math.PI) / 180;
  const at = (px: number, py: number) => `${n(x + (px * Math.cos(t) - py * Math.sin(t)) * size)} ${n(y + (px * Math.sin(t) + py * Math.cos(t)) * size)}`;
  let leaves = "";
  let stems = "";
  for (const side of [-1, 1]) {
    stems += `M${at(0, 0.45)}Q${at(side * 0.22, 0.1)} ${at(side * 0.95, -0.4)}`;
    for (let i = 0; i < 7; i++) {
      const f = 0.2 + Math.floor(i / 2) * 0.26 + (i % 2) * 0.05;
      // a place on the stem, and leaves to both sides of it
      const [sx, sy] = [side * (2 * f * (1 - f) * 0.22 + f * f * 0.95), (1 - f) ** 2 * 0.45 + 2 * f * (1 - f) * 0.1 - f * f * 0.4];
      const out = i === 6 ? 0 : i % 2 ? 0.75 : -0.75;
      const a = -0.6 + out;
      const [lx, ly] = [Math.cos(a) * 0.29 * side, Math.sin(a) * 0.29];
      const [wx, wy] = [-ly * 0.3, lx * 0.3];
      leaves += `M${at(sx, sy)}Q${at(sx + lx / 2 + wx, sy + ly / 2 + wy)} ${at(sx + lx, sy + ly)}Q${at(sx + lx / 2 - wx, sy + ly / 2 - wy)} ${at(sx, sy)}Z`;
    }
  }
  return { stems, leaves };
}

interface Row {
  text: string;
  italic: boolean;
  scale: number;
}
/** A name as rows: given names, the family name slanted below, and the years. */
function rowsOf(p: PosterPerson, split: 1 | 2): Row[] {
  const words = p.name.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop()! : null;
  const given = split === 2 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [words.join(" ")];
  return [...given.map((text) => ({ text, italic: false, scale: 1 })), ...(last ? [{ text: last, italic: isLatin(last), scale: 0.88 }] : []), ...(p.years ? [{ text: p.years, italic: false, scale: 0.52 }] : [])];
}
const LEAD = 1.24;

/** Writes a name around x,y, as large as `fits` allows (given half the width and the whole height it takes). */
function name(out: FanShape[], measure: Measure, p: PosterPerson, x: number, y: number, turn: number, most: number, fill: string, fits: (half: number, tall: number) => boolean) {
  let best: { rows: Row[]; size: number } | null = null;
  for (const split of [1, 2] as const) {
    const rows = rowsOf(p, split);
    const wide = Math.max(...rows.map((r) => (measure(r.text, r.scale < 0.6 ? "sans" : "serif", r.italic) / 100) * r.scale));
    const tall = rows.reduce((a, r) => a + r.scale * LEAD, 0);
    let size = most;
    while (size > 5 && !fits((wide * size) / 2, tall * size)) size *= 0.96;
    if (!best || size > best.size * 1.08) best = { rows, size };
  }
  const { rows, size } = best!;
  let down = (-rows.reduce((a, r) => a + r.scale * LEAD, 0) * size) / 2;
  const t = (turn * Math.PI) / 180;
  for (const r of rows) {
    const base = down + r.scale * size * 0.94;
    out.push({ kind: "text", text: r.text, x: n(x - Math.sin(t) * base), y: n(y + Math.cos(t) * base), turn, size: n(r.scale * size), face: r.scale < 0.6 ? "sans" : "serif", italic: r.italic, fill });
    down += r.scale * LEAD * size;
  }
}

export interface FanWords {
  title: string;
  brand: string;
  subtitle: string;
  /** ancestors named below the half circle, with their heading */
  lines: { label: string; steps: string[] }[];
}

/** The fan alone. `bare` leaves out all names and signs: an emblem, or a sheet to fill in by hand. */
export function fanShapes(kind: FanKind, slots: readonly (PosterPerson | null)[], rings: number, measure: Measure, bare?: "emblem" | "blank"): FanShape[] {
  const { cx, cy, span, inner, outer } = PLACE[kind];
  const out: FanShape[] = [];
  const at = (r: number, a: number) => `${n(cx + Math.cos(rad(a)) * r)} ${n(cy + Math.sin(rad(a)) * r)}`;
  const arc = (r: number, from: number, to: number) => {
    // in two halves, so that a whole circle is drawn too
    const mid = (from + to) / 2;
    return `A${r} ${r} 0 0 ${to > from ? 1 : 0} ${at(r, mid)}A${r} ${r} 0 0 ${to > from ? 1 : 0} ${at(r, to)}`;
  };
  const unit = outer / 738;
  const step = (outer - inner) / (rings - 1);
  const half = span / 2;

  // a finely divided scale around the fan
  const [d1, d2] = [outer + 16 * unit, outer + 34 * unit];
  out.push({ kind: "path", d: `M${at(d1, -half)}${arc(d1, -half, half)}M${at(d2, -half)}${arc(d2, -half, half)}`, stroke: LINE, width: 1.2 * unit });
  let ticks = "";
  let marks = "";
  let dots = "";
  const major = span / (span === 180 ? 4 : 16);
  for (let i = 0; i <= span; i++) {
    const a = i - half;
    const whole = i / major;
    if (Math.abs(whole - Math.round(whole)) < 0.01) continue;
    if (i % 5) ticks += `M${at(d1 + 3 * unit, a)}L${at(d1 + 7 * unit, a)}`;
    else marks += `M${at(d1 + 3 * unit, a)}L${at(d1 + 13 * unit, a)}`;
  }
  for (let i = 0; i <= Math.round(span / major) - (span === 360 ? 1 : 0); i++) {
    const a = i * major - half;
    marks += `M${at(d1 + 2 * unit, a)}L${at(d2, a)}`;
    const [x, y] = [cx + Math.cos(rad(a)) * d2, cy + Math.sin(rad(a)) * d2];
    const r = 3.6 * unit;
    dots += `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
  }
  out.push({ kind: "path", d: ticks, stroke: LINE, width: 0.8 * unit }, { kind: "path", d: marks, stroke: LINE, width: 1.4 * unit }, { kind: "path", d: dots, fill: LINE });

  for (let g = rings - 1; g >= 1; g--) {
    const each = 2 ** g;
    const [r1, r2] = [inner + step * (g - 1), inner + step * g];
    const turnOf = span / each;
    for (let i = 0; i < each; i++) {
      const p = slots[each - 1 + i] ?? null;
      const left = i < each / 2;
      const [a1, a2] = [i * turnOf - half, (i + 1) * turnOf - half];
      const fill = p || bare === "emblem" ? FILLS[g - 1]![(left ? 0 : 2) + (i % 2)]! : EMPTY[g > 3 ? 1 : 0][left ? 0 : 1];
      out.push({ kind: "path", d: `M${at(r1, a1)}${arc(r1, a1, a2)}L${at(r2, a2)}${arc(r2, a2, a1)}Z`, fill, stroke: FAN_PAPER, width: 5 * unit });
      if (bare) continue;
      const a = (a1 + a2) / 2;
      const rm = (r1 + r2) / 2;
      const [x, y] = [cx + Math.cos(rad(a)) * rm, cy + Math.sin(rad(a)) * rm];
      const upright = Math.abs(a) > 90 ? a + 180 : a;
      if (!p) {
        const ink = left ? "#a3b09a" : "#c2a184";
        const room = Math.min(step * 0.36, r1 * Math.tan(Math.min(80, turnOf / 2) * (Math.PI / 180)) * 0.7, 56 * unit);
        if (g < 4) {
          const s = sprig(x, y, room, upright);
          out.push({ kind: "path", d: s.stems, stroke: ink, width: 1.1 * unit }, { kind: "path", d: s.leaves + star(x + Math.sin((upright * Math.PI) / 180) * room * 0.22, y - Math.cos((upright * Math.PI) / 180) * room * 0.22, room * 0.17, upright), fill: ink });
        } else out.push({ kind: "path", d: star(x, y, 8 * unit, upright), fill: ink });
        continue;
      }
      const halfTurn = (turnOf / 2) * (Math.PI / 180);
      const words = g < 3 ? "#ffffff" : FAN_INK;
      if (g > 4) {
        // narrow places: the name runs outwards
        name(out, measure, p, x, y, a < 0 ? a + 90 : a - 90, step * 0.2, words, (h, tall) => h < step * 0.43 && tall < 2 * (rm - h) * Math.tan(halfTurn) * 0.86);
      } else
        name(out, measure, p, x, y, upright, step * (g < 3 ? 0.27 : 0.235), words, (h, tall) => {
          const [low, high] = [rm - tall / 2, rm + tall / 2];
          return tall < step * 0.84 && Math.hypot(h, high) < r2 - 5 * unit && (halfTurn >= 1.5 || h < low * Math.tan(halfTurn) - 9 * unit);
        });
    }
  }

  // the person in the middle
  const r0 = inner - 5 * unit;
  const whole = kind !== "half";
  const ring = r0 - (whole ? 9 : 12) * unit;
  out.push({ kind: "path", d: whole ? `M${at(r0, 0)}${arc(r0, 0, 360)}Z` : `M${at(r0, -90)}${arc(r0, -90, 90)}Z`, fill: bare === "blank" ? "#dfe6e2" : FAN_INK });
  if (bare === "blank") return out;
  out.push({ kind: "path", d: whole ? `M${at(ring, 0)}${arc(ring, 0, 360)}Z` : `M${at(ring, -86)}${arc(ring, -86, 86)}`, stroke: LIGHT, width: 1.3 * unit });
  const up = cy - r0 * (whole ? 0.52 : 0.72);
  out.push({ kind: "path", d: star(cx, bare ? cy - (whole ? 0 : r0 * 0.4) : up, (bare ? 34 : 11) * unit), fill: LIGHT });
  const me = slots[0];
  if (!bare && me) {
    const y = whole ? cy + r0 * 0.12 : cy - r0 * 0.33;
    name(out, measure, me, cx, y, 0, r0 * (whole ? 0.27 : 0.23), "#ffffff", (h, tall) => tall < r0 * (whole ? 1 : 0.6) && Math.hypot(h, Math.abs(y - cy) + tall / 2) < ring - 8 * unit);
  }
  return out;
}

/** The whole sheet of a colour fan: border, title, fan and older ancestors. */
export function fanPoster(kind: FanKind, slots: readonly (PosterPerson | null)[], rings: number, words: FanWords, measure: Measure): FanShape[] {
  const { w, h, cx } = PLACE[kind];
  const out: FanShape[] = [{ kind: "path", d: `M32 32H${w - 32}V${h - 32}H32Z`, stroke: "#cdb583", width: 1.4 }, ...fanShapes(kind, slots, rings, measure)];
  const wide = (s: string, face: Face, size: number, spaced = false) => (measure(s, face, false) * size) / 100 + (spaced && isLatin(s) ? s.length * size * 0.26 : 0);
  const shrink = (s: string, face: Face, most: number, room: number, spaced = false) => {
    let size = most;
    while (size > most * 0.2 && wide(s, face, size, spaced) > room) size *= 0.96;
    return size;
  };
  const write = (text: string, y: number, most: number, room: number, o: { face?: Face; fill?: string; spaced?: boolean; x?: number } = {}) => {
    const { face = "serif", fill = FAN_INK, spaced = false, x = cx } = o;
    const size = shrink(text, face, most, room, spaced);
    out.push({ kind: "text", text: spaced && isLatin(text) ? text.toUpperCase() : text, x: n(x), y: n(y), turn: 0, size: n(size), face, spaced: spaced && isLatin(text), fill });
    return wide(text, face, size, spaced);
  };
  const rules = (y: number, reach: number, from: number, long: number) => {
    // a line and a star on both sides of a title, where there is room for them
    const end = Math.min(from + long, reach);
    if (end - from < 40) return;
    out.push({ kind: "path", d: `M${n(cx - from)} ${y}H${n(cx - end)}M${n(cx + from)} ${y}H${n(cx + end)}`, stroke: LINE, width: 1.4 }, { kind: "path", d: star(cx - end - 22, y, 9) + star(cx + end + 22, y, 9), fill: LINE });
  };
  if (kind === "half") {
    write(words.brand, 91, 17, 500, { face: "sans", fill: FAN_GOLD, spaced: true });
    const t = write(words.title, 172, 82, 1000, { face: "title" });
    rules(158, 640, t / 2 + 56, 230);
    const count = words.lines.length;
    if (!count) write(words.subtitle, 1090, 32, 1500);
    // each line of ancestors gets a share of the width by its length
    const full = words.lines.map((l) => l.steps.join("  →  "));
    const need = words.lines.map((l, i) => Math.max(wide(full[i]!, "serif", 27), wide(l.label, "sans", 15, true)) + 70);
    const all = need.reduce((a, b) => a + b, 0);
    let x = (w - Math.min(all, w - 110)) / 2;
    const k = Math.min(1, (w - 110) / all);
    words.lines.forEach((l, i) => {
      const room = need[i]! * k;
      const mid = x + room / 2;
      write(l.label, 1053, 15, room - 36, { face: "sans", fill: FAN_GOLD, spaced: true, x: mid });
      write(full[i]!, 1104, count === 1 && l.steps.length === 1 ? 38 : 27, room - 36, { x: mid });
      x += room;
      if (i < count - 1) out.push({ kind: "path", d: `M${n(x)} 1034V1112`, stroke: "#cdb583", width: 1.4 });
    });
  } else if (kind === "wide") {
    write(words.brand, 965, 17, 260, { face: "sans", fill: FAN_GOLD, spaced: true });
    write(words.title, 1045, 74, 600, { face: "title" });
    const t = write(words.subtitle, 1112, 21, 640);
    rules(1106, 400, t / 2 + 34, 100);
  } else {
    const t = write(words.title, 101, 60, 660, { face: "title" });
    rules(83, 410, t / 2 + 28, 150);
    write(`${words.brand} · ${words.subtitle}`, 1132, 20, 1000);
  }
  return out;
}
