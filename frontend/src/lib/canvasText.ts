/** Colours, faces and wrapped text shared by the pictures a family can save (cards.ts, posters.ts). */
export const INK = "#231a12";
export const MUTED = "#5c4b3b";
export const KUMKUM = "#7c2d12";
export const PAPER = "#fbf7ef";
export const GOLD = "#c9a24c";
export const DISPLAY = '"Noto Serif", "Noto Serif Devanagari", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Telugu", serif';
export const SANS = '"Noto Sans", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Telugu", sans-serif';

export type Ctx = CanvasRenderingContext2D;

export function lines(c: Ctx, text: string, width: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  out.push(line);
  if (out.length > max) {
    out.length = max;
    out[max - 1] += "…";
  }
  return out;
}

/** Centred text that wraps, and shrinks when one word is too wide. Returns the y below it. */
export function text(c: Ctx, s: string, x: number, y: number, o: { size: number; width: number; weight?: number; color?: string; font?: string; max?: number; italic?: boolean }): number {
  let size = o.size;
  const set = () => (c.font = `${o.italic ? "italic " : ""}${o.weight ?? 400} ${size}px ${o.font ?? DISPLAY}`);
  set();
  while (size > o.size * 0.45 && (lines(c, s, o.width, 99).length > (o.max ?? 3) || lines(c, s, o.width, 99).some((l) => c.measureText(l).width > o.width))) {
    size -= 2;
    set();
  }
  c.fillStyle = o.color ?? INK;
  c.textAlign = "center";
  for (const l of lines(c, s, o.width, o.max ?? 3)) {
    y += size * 1.35;
    c.fillText(l, x, y);
  }
  return y;
}
