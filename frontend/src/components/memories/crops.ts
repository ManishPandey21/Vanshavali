/** Geometry of the prints on a photographed album page. Everything is a fraction (0-1) of the page. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Turn = 0 | 90 | 180 | 270;
export type Corner = "nw" | "ne" | "sw" | "se";

/** Smaller than this is a slip of the finger, not a print. */
export const MIN_SIDE = 0.04;
const MAX_PIXELS = 16_000_000; // iPhones refuse larger canvases
const JPEG_QUALITY = 0.92;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Keep a box on the page and at least MIN_SIDE wide and high. */
export function fit(b: Box): Box {
  const w = clamp(b.w, MIN_SIDE, 1);
  const h = clamp(b.h, MIN_SIDE, 1);
  return { x: clamp(b.x, 0, 1 - w), y: clamp(b.y, 0, 1 - h), w, h };
}

export function between(ax: number, ay: number, bx: number, by: number): Box {
  const [x1, x2] = [clamp(Math.min(ax, bx), 0, 1), clamp(Math.max(ax, bx), 0, 1)];
  const [y1, y2] = [clamp(Math.min(ay, by), 0, 1), clamp(Math.max(ay, by), 0, 1)];
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function isPrint(b: Box): boolean {
  return b.w >= MIN_SIDE && b.h >= MIN_SIDE;
}

/** Drag one corner; the opposite corner stays where it is. */
export function dragCorner(b: Box, corner: Corner, dx: number, dy: number): Box {
  const [r, btm] = [b.x + b.w, b.y + b.h];
  const west = corner === "nw" || corner === "sw";
  const north = corner === "nw" || corner === "ne";
  const x = west ? clamp(b.x + dx, 0, r - MIN_SIDE) : b.x;
  const y = north ? clamp(b.y + dy, 0, btm - MIN_SIDE) : b.y;
  return {
    x,
    y,
    w: (west ? r : clamp(r + dx, b.x + MIN_SIDE, 1)) - x,
    h: (north ? btm : clamp(btm + dy, b.y + MIN_SIDE, 1)) - y,
  };
}

export function turned(t: Turn): Turn {
  return ((t + 90) % 360) as Turn;
}

/** Size of the cut-out in real pixels, before turning. */
export function cutSize(b: Box, pageW: number, pageH: number, maxSide = Infinity): { w: number; h: number } {
  const w = b.w * pageW;
  const h = b.h * pageH;
  const scale = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Cut one print out of the page onto a canvas, upright. Runs only in this browser. */
export function drawPrint(canvas: HTMLCanvasElement, page: HTMLImageElement, b: Box, turn: Turn, maxSide?: number): void {
  const { w, h } = cutSize(b, page.naturalWidth, page.naturalHeight, maxSide);
  const sideways = turn === 90 || turn === 270;
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.imageSmoothingQuality = "high";
  g.translate(canvas.width / 2, canvas.height / 2);
  g.rotate((turn * Math.PI) / 180);
  g.drawImage(page, b.x * page.naturalWidth, b.y * page.naturalHeight, b.w * page.naturalWidth, b.h * page.naturalHeight, -w / 2, -h / 2, w, h);
}

export function printFile(page: HTMLImageElement, b: Box, turn: Turn, name: string): Promise<File> {
  const canvas = document.createElement("canvas");
  drawPrint(canvas, page, b, turn);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type: "image/jpeg" })) : reject(new Error("canvas"))), "image/jpeg", JPEG_QUALITY);
  });
}
