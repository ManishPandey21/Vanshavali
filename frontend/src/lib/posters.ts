import type { PosterCard, PosterPerson } from "./cards";
import { DISPLAY, INK, KUMKUM, MUTED, SANS, lines, text, type Ctx } from "./canvasText";
import { BOTANICAL_TREE, GREEN_TREE, SEPIA_TREE, corners, drawTree, flourish, frameWidth, gilt, paper, pictureFrame, plaque, scrollBorder } from "./posterArt";

/**
 * The designs of the framed vanshavali besides the simple one (cards.ts). Loaded only when a family
 * chooses one. Slot n's parents are 2n+1 (father) and 2n+2 (mother), as everywhere in the poster.
 */

const generationOf = (slot: number) => Math.floor(Math.log2(slot + 1));
const generationsOf = (d: PosterCard) => Math.log2(d.slots.length + 1);
/** Place of a slot within its generation, counted from 0. */
const placeOf = (slot: number) => slot + 1 - 2 ** generationOf(slot);

/** A name with its years below, in the middle of a box and as large as fits. */
function person(c: Ctx, p: PosterPerson, x: number, cy: number, w: number, h: number, most: number, o: { rows?: number; font?: string } = {}) {
  const font = o.font ?? SANS;
  const small = (size: number) => Math.max(size * 0.76, most * 0.6); // years stay readable under a long name
  let size = most;
  for (; size > 12; size -= 1) {
    c.font = `700 ${size}px ${font}`;
    const rows = lines(c, p.name, w, 99);
    const tall = size * 1.28 * rows.length + (p.years ? small(size) * 1.3 : 0);
    if (rows.length <= (o.rows ?? 2) && tall <= h && rows.every((l) => c.measureText(l).width <= w)) break;
  }
  c.font = `700 ${size}px ${font}`;
  const rows = lines(c, p.name, w, o.rows ?? 2);
  const tall = size * 1.28 * rows.length + (p.years ? small(size) * 1.3 : 0);
  let y = cy - tall / 2 + size * 0.98;
  c.textAlign = "center";
  c.fillStyle = INK;
  for (const l of rows) {
    c.fillText(l, x, y, w);
    y += size * 1.28;
  }
  if (!p.years) return;
  c.font = `400 ${small(size)}px ${font}`;
  c.fillStyle = MUTED;
  c.fillText(p.years, x, y - size * 0.16, w);
}

function blankName(c: Ctx, blank: string, x: number, cy: number, w: number, size: number) {
  text(c, blank, x, cy - size * 1.02, { size, width: w, color: "#6b5a48", font: SANS, max: 1, italic: true });
}

/** A gilded tree: the person at its roots, five generations upwards on name plates. */
function heirloom(c: Ctx, d: PosterCard, w: number, h: number) {
  const f = frameWidth(d.frame ?? "none", w, h);
  paper(c, w, h, ["#fffaf0", "#fbf1dc", "#ecd9b4"], 0.05);
  const edge = f + 44;
  scrollBorder(c, edge, edge, w - edge * 2, h - edge * 2, 50);
  const inner = edge + 74;
  corners(c, inner, inner, w - inner * 2, h - inner * 2, 250);
  const generations = generationsOf(d);
  let y = text(c, d.title, w / 2, inner - 24, { size: 104, width: w * 0.5, weight: 700, color: KUMKUM, max: 1 });
  c.font = `700 104px ${DISPLAY}`;
  const half = Math.min(w * 0.25, c.measureText(d.title).width / 2) + 60;
  flourish(c, w / 2 + half, y - 32, 270, 1);
  flourish(c, w / 2 - half, y - 32, 270, -1);
  y = text(c, d.subtitle, w / 2, y + 2, { size: 44, width: w * 0.6, color: MUTED, font: SANS, max: 1 });
  const foot = h - inner - 150;
  drawTree(c, w / 2, foot, (foot - y - 50) / 1.06, GREEN_TREE, { seed: 7, spread: 0.85, alpha: 0.82 });

  const area = { x: inner + 26, y: y + 74, w: w - inner * 2 - 52, h: h - inner - 60 - (y + 74) };
  const rowH = area.h / generations;
  const big = 1 + (5 - generations) * 0.2;
  const boxH = Math.min(178 * big, rowH * 0.5);
  const at = (slot: number) => {
    const g = generationOf(slot);
    const cell = area.w / 2 ** g;
    return { g, x: area.x + cell * (placeOf(slot) + 0.5), y: area.y + (generations - 1 - g) * rowH + (rowH - boxH) / 2, w: Math.min(cell - 18, 460 * big) };
  };
  for (let s = 1; s < d.slots.length; s += 2) {
    const [a, b, child] = [at(s), at(s + 1), at((s - 1) / 2)];
    const low = a.y + boxH;
    const mid = low + (child.y - low) * 0.5;
    const r = Math.min(26, (mid - low) * 0.7);
    gilt(c, 11, () => {
      c.moveTo(a.x, low);
      c.lineTo(a.x, mid - r);
      c.quadraticCurveTo(a.x, mid, a.x + r, mid);
      c.lineTo(b.x - r, mid);
      c.quadraticCurveTo(b.x, mid, b.x, mid - r);
      c.lineTo(b.x, low);
      c.moveTo(child.x, mid);
      c.lineTo(child.x, child.y);
    });
  }
  d.slots.forEach((p, s) => {
    const b = at(s);
    const crest = b.g < 3;
    plaque(c, b.x - b.w / 2, b.y, b.w, boxH, { fill: p ? "#fffdf6" : "rgba(255,250,236,0.97)", line: crest ? 10 : 7, crest });
    const size = ([56, 50, 43, 34, 27][b.g] ?? 26) * big;
    const cy = b.y + boxH / 2;
    if (p) person(c, p, b.x, cy, b.w - (crest ? 64 : 34), boxH - (crest ? 60 : 34), size, { rows: b.g > 2 ? 3 : 2 });
    else blankName(c, d.blank, b.x, cy, b.w - 36, size * 0.72);
  });
}

/** An old engraving: father's side to the left, mother's to the right, up to seven generations. */
function branches(c: Ctx, d: PosterCard, w: number, h: number) {
  const f = frameWidth(d.frame ?? "none", w, h);
  const k = w / 3508; // seven generations are drawn on a larger sheet
  paper(c, w, h, ["#fdf8ec", "#f9f0dd", "#efe0c2"], 0.05);
  const edge = f + 60 * k;
  const generations = generationsOf(d);
  drawTree(c, w / 2, h - edge - 150 * k, h - edge * 2 - 60 * k, SEPIA_TREE, { seed: 21, spread: 0.7, alpha: 0.85 });

  const columns = Math.max(1, generations - 1);
  const middle = 40 * k; // half the gap between the two parents
  const colW = (w / 2 - edge - middle) / columns;
  const boxW = Math.min(colW - (columns > 4 ? 44 : 70) * k, 560 * k);
  const top = edge + 10 * k;
  const area = h - edge * 2 - 20 * k;
  const line = 3.2 * k;
  const at = (slot: number) => {
    const g = generationOf(slot);
    if (g === 0) return { g, side: 0, x: w / 2, y: h - edge - 150 * k, w: Math.max(boxW, 430 * k), h: 200 * k };
    const each = 2 ** (g - 1);
    const place = placeOf(slot);
    const side = place < each ? -1 : 1;
    const row = area / each;
    return { g, side, x: w / 2 + side * (middle + (g - 1) * colW + (columns > 1 ? boxW / 2 : colW / 2)), y: top + row * ((place % each) + 0.5), w: boxW, h: Math.min(row * 0.84, ([0, 210, 200, 190, 170, 140, 90][g] ?? 90) * k) };
  };
  c.strokeStyle = "#3f2f1b";
  c.lineWidth = line;
  c.beginPath();
  for (let s = 1; s < d.slots.length; s += 2) {
    const [a, b, child] = [at(s), at(s + 1), at((s - 1) / 2)];
    if (s === 1) {
      // the marriage line, and down from it to the person
      c.moveTo(a.x + a.w / 2, a.y);
      c.lineTo(b.x - b.w / 2, b.y);
      c.moveTo(w / 2, a.y);
      c.lineTo(w / 2, child.y - child.h / 2);
      continue;
    }
    const out = child.x + (child.side * child.w) / 2;
    const near = a.x - (a.side * a.w) / 2;
    const x = (out + near) / 2;
    c.moveTo(out, child.y);
    c.lineTo(x, child.y);
    c.moveTo(near, a.y);
    c.lineTo(x, a.y);
    c.lineTo(x, b.y);
    c.lineTo(near, b.y);
  }
  c.stroke();
  d.slots.forEach((p, s) => {
    const b = at(s);
    c.beginPath();
    c.roundRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, Math.min(18 * k, b.h * 0.22));
    c.fillStyle = p ? "#ecdcba" : "rgba(246,236,213,0.95)";
    c.fill();
    c.lineWidth = line * 0.7;
    c.stroke();
    const size = ([56, 50, 46, 42, 38, 33, 27][b.g] ?? 26) * k * (1 + Math.max(0, 5 - generations) * 0.1);
    // an empty place stays empty, so that it can be filled in by hand
    if (p) person(c, p, b.x, b.y, b.w - 26 * k, b.h - (b.g > 5 ? 12 : 30) * k, size, { rows: b.g > 5 ? 1 : b.g > 4 ? 2 : 3, font: DISPLAY });
  });

  // the title plate in the crown, above the parents
  const pw = Math.min(1150 * k, columns > 1 ? 2 * (middle + colW) - 60 * k : w * 0.5);
  const [px, py, ph] = [w / 2 - pw / 2, edge + 10 * k, 400 * k];
  c.fillStyle = "#e8d6b0";
  c.fillRect(px, py, pw, ph);
  c.strokeStyle = "#3f2f1b";
  c.lineWidth = line;
  c.strokeRect(px, py, pw, ph);
  c.lineWidth = line * 0.5;
  c.strokeRect(px + 22 * k, py + 22 * k, pw - 44 * k, ph - 44 * k);
  corners(c, px + 32 * k, py + 32 * k, pw - 64 * k, ph - 64 * k, 105 * k);
  const write = (from: number, size: number) => {
    const y = text(c, d.title, w / 2, from, { size: size * k, width: pw - 200 * k, weight: 700, max: 2 });
    return text(c, d.subtitle, w / 2, y + 12 * k, { size: 38 * k, width: pw - 260 * k, color: MUTED, max: 2 });
  };
  c.globalAlpha = 0; // first unseen, to find the size that fits the plate
  let size = 118;
  while (size > 50 && write(0, size) > ph - 84 * k) size -= 6;
  const tall = write(0, size);
  c.globalAlpha = 1;
  write(py + (ph - tall) / 2 - 8 * k, size);
}

const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\s]+$/u;

/** A fan opening to the right over a botanical tree, up to six generations, on an upright sheet. */
function fan(c: Ctx, d: PosterCard, w: number, h: number) {
  const f = frameWidth(d.frame ?? "none", w, h);
  paper(c, w, h, ["#eee2c9", "#e2d3b3", "#bfa67c"], 0.09);
  drawTree(c, f + w * 0.12, h - f - 210, h * 0.86, BOTANICAL_TREE, { seed: 33, spread: 0.42, alpha: 0.95 });
  const generations = generationsOf(d);
  const cx = f + 70;
  const cy = h / 2;
  const [r0, r1] = [190, w - f * 2 - 70 - 330];
  // the outer rings are narrow wedges, so they get more length for the same names
  const share = Array.from({ length: generations }, (_, g) => (g === 0 ? 1.15 : 1 + g * 0.11));
  const all = share.reduce((a, b) => a + b, 0);
  const rings = [r0];
  for (const n of share) rings.push(rings[rings.length - 1]! + ((r1 - r0) * n) / all);
  const turn = Math.PI / 2; // the whole opening
  const wedge = () => {
    c.beginPath();
    c.arc(cx, cy, r1, -turn / 2, turn / 2);
    c.arc(cx, cy, r0, turn / 2, -turn / 2, true);
    c.closePath();
  };
  wedge();
  c.fillStyle = "rgba(240,229,205,0.82)";
  c.fill();
  c.strokeStyle = "#2a2018";
  c.lineCap = "butt";
  c.lineJoin = "miter";
  c.lineWidth = 7;
  c.stroke();
  c.lineWidth = 5;
  c.beginPath();
  for (let g = 1; g < generations; g++) {
    const r = rings[g]!;
    const next = rings[g + 1]!;
    c.moveTo(cx + Math.cos(-turn / 2) * r, cy + Math.sin(-turn / 2) * r);
    c.arc(cx, cy, r, -turn / 2, turn / 2);
    for (let i = 1; i < 2 ** g; i += 1) {
      const a = -turn / 2 + (i / 2 ** g) * turn;
      c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      c.lineTo(cx + Math.cos(a) * next, cy + Math.sin(a) * next);
    }
  }
  c.stroke();
  d.slots.forEach((p, s) => {
    if (!p) return; // left open, to be filled in by hand
    const g = generationOf(s);
    const a = -turn / 2 + ((placeOf(s) + 0.5) / 2 ** g) * turn;
    const r = rings[g]!;
    const ring = rings[g + 1]! - r;
    c.save();
    c.translate(cx, cy);
    c.rotate(a);
    const tall = ((r + ring * 0.12) * turn) / 2 ** g;
    person(c, p, r + ring / 2, 0, ring - 36, Math.min(tall * 0.86, 420), [62, 58, 50, 44, 38, 33][g] ?? 32, { rows: g < 4 ? 3 : 2, font: DISPLAY });
    c.restore();
  });

  // the title runs down the right side: letter under letter in Latin script, turned in the others,
  // whose letters join
  const x = w - f - 160;
  const room = h - f * 2 - 420;
  const title = d.title.trim();
  c.fillStyle = "#2a2018";
  c.textAlign = "center";
  if (LATIN.test(title) && title.length <= 22) {
    const letters = [...title.toUpperCase()];
    const units = letters.reduce((n, l) => n + (l === " " ? 0.6 : 1), 0);
    const step = Math.min(190, room / units);
    c.font = `400 ${step * 0.74}px ${DISPLAY}`;
    let y = cy - (units * step) / 2;
    for (const l of letters) {
      const tall = l === " " ? step * 0.6 : step;
      if (l !== " ") c.fillText(l, x, y + tall * 0.78);
      y += tall;
    }
  } else {
    c.save();
    c.translate(x, cy);
    c.rotate(Math.PI / 2);
    text(c, title, 0, -115, { size: 130, width: room, color: "#2a2018", max: 1 });
    c.restore();
  }
  // what it shows, on a slip of paper over the roots
  c.font = `400 42px ${DISPLAY}`;
  const slip = Math.min(w - f * 2 - 700, c.measureText(d.subtitle).width) + 90;
  const [sx, sy] = [w * 0.5, h - f - 190];
  c.fillStyle = "#f0e5cd";
  c.fillRect(sx - slip / 2, sy, slip, 96);
  c.lineWidth = 3;
  c.strokeRect(sx - slip / 2, sy, slip, 96);
  text(c, d.subtitle, sx, sy + 4, { size: 42, width: slip - 60, color: "#3d2e1e", max: 1 });
}

/** Draws a poster in one of these designs, with its picture frame on top. */
export function drawPosterDesign(c: Ctx, d: PosterCard, w: number, h: number) {
  if (d.design === "heirloom") heirloom(c, d, w, h);
  else if (d.design === "branches") branches(c, d, w, h);
  else fan(c, d, w, h);
  pictureFrame(c, w, h, d.frame ?? "none");
}
