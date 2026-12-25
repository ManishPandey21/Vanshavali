/**
 * Fitting words onto the family card (ADR-0050 §1). SVG text neither wraps nor shrinks by itself, and
 * the HTML card should break a name in the same places, so both ask here.
 */

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
/** Letters as people read them: a consonant is never parted from its vowel sign. */
export const letters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map((g) => g.segment) : [...s]);

let pen: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number>();
/** Width at 100px in the page's own font; an estimate where there is no canvas (tests). */
function width100(text: string, weight: number): number {
  const key = `${weight}|${text}`;
  const had = known.get(key);
  if (had !== undefined) return had;
  if (pen === undefined) {
    pen = typeof CanvasRenderingContext2D === "undefined" ? null : document.createElement("canvas").getContext("2d");
    // widths measured before the web font arrived are wrong afterwards
    if (pen) document.fonts?.addEventListener?.("loadingdone", () => known.clear());
  }
  let w: number;
  if (pen) {
    pen.font = `${weight} 100px ${getComputedStyle(document.body).fontFamily}`;
    w = pen.measureText(text).width;
  } else w = letters(text).length * (weight >= 600 ? 57 : 52);
  if (known.size > 20_000) known.clear();
  known.set(key, w);
  return w;
}
export const textWidth = (text: string, size: number, weight = 400) => (width100(text, weight) * size) / 100;

/** The text, or as much of it as fits followed by "…". */
export function clipText(text: string, room: number, size: number, weight = 400): string {
  if (textWidth(text, size, weight) <= room) return text;
  const all = letters(text);
  let n = all.length - 1;
  while (n > 1 && textWidth(`${all.slice(0, n).join("").trimEnd()}…`, size, weight) > room) n--;
  return `${all.slice(0, n).join("").trimEnd()}…`;
}

export interface FittedName {
  lines: string[];
  size: number;
}

/**
 * "Subramanian Iyer" on a narrow card: "Subrama-" above "nian Iyer". Every letter is there, which
 * "Subrama…" is not. At least three letters on either side of the hyphen; null when two lines are too few.
 */
function partLongWord(words: string[], room: number, size: number, weight: number): string[] | null {
  const [first, ...rest] = words;
  if (!/^\p{Script=Latin}+$/u.test(first ?? "")) return null;
  const all = letters(first);
  for (let n = all.length - 3; n >= 3; n--) {
    const top = `${all.slice(0, n).join("")}-`;
    if (textWidth(top, size, weight) > room) continue;
    const below = [all.slice(n).join(""), ...rest].join(" ");
    return textWidth(below, size, weight) <= room ? [top, below] : null;
  }
  return null;
}

/**
 * A name on at most two lines, broken between words, at the largest of the given sizes where every
 * word fits; else with its long first word parted. Only when that is too wide as well is it cut.
 */
export function fitName(name: string, room: number, sizes: readonly number[], maxLines = 2, weight = 600): FittedName {
  const words = name.trim().split(/\s+/);
  const wrap = (size: number) => {
    const lines: string[] = [];
    for (const w of words) {
      const longer = lines.length ? `${lines[lines.length - 1]} ${w}` : w;
      if (lines.length && textWidth(longer, size, weight) <= room) lines[lines.length - 1] = longer;
      else lines.push(w);
    }
    return lines;
  };
  for (const size of sizes) {
    const lines = wrap(size);
    if (lines.length <= maxLines && lines.every((l) => textWidth(l, size, weight) <= room)) return { lines, size };
  }
  const size = sizes[sizes.length - 1];
  const parted = maxLines === 2 ? partLongWord(words, room, size, weight) : null;
  if (parted) return { lines: parted, size };
  const lines = wrap(size);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = lines.slice(maxLines - 1).join(" ");
  return { lines: kept.map((l) => clipText(l, room, size, weight)), size };
}
