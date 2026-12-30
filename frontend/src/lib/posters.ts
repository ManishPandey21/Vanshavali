import type { PosterCard, PosterPerson } from "./cards";
import { DISPLAY, INK, KUMKUM, MUTED, SANS, lines, text, type Ctx } from "./canvasText";
import greenTree from "../assets/keepsake/book/tree-green.webp";
import { WALL_COLUMNS, knownTree } from "./knownTree";
import { BARE_TREE, BOTANICAL_TREE, GREEN_TREE, SEPIA_TREE, corners, drawTree, flourish, frameWidth, gilt, paper, pictureFrame, plaque, scrollBorder } from "./posterArt";

/**
 * The designs of the framed vanshavali besides the simple one (cards.ts). Loaded only when a family
 * chooses one. Slot n's parents are 2n+1 (father) and 2n+2 (mother), as everywhere in the poster.
 */

const generationOf = (slot: number) => Math.floor(Math.log2(slot + 1));
const generationsOf = (d: PosterCard) => Math.log2(d.slots.length + 1);
/** Place of a slot within its generation, counted from 0. */
const placeOf = (slot: number) => slot + 1 - 2 ** generationOf(slot);

/** A name with its years below, in the middle of a box and as large as fits. */
function person(c: Ctx, p: PosterPerson, x: number, cy: number, w: number, h: number, most: number, o: { rows?: number; font?: string; weight?: number; color?: string } = {}) {
  const font = o.font ?? SANS;
  const small = (size: number) => Math.max(size * 0.76, Math.min(size * 0.95, most * 0.6)); // years stay readable under a long name
  let size = most;
  for (; size > 12; size -= 1) {
    c.font = `${o.weight ?? 700} ${size}px ${font}`;
    const rows = lines(c, p.name, w, 99);
    const tall = size * 1.28 * rows.length + (p.years ? small(size) * 1.3 : 0);
    if (rows.length <= (o.rows ?? 2) && tall <= h && rows.every((l) => c.measureText(l).width <= w)) break;
  }
  c.font = `${o.weight ?? 700} ${size}px ${font}`;
  const rows = lines(c, p.name, w, o.rows ?? 2);
  const tall = size * 1.28 * rows.length + (p.years ? small(size) * 1.3 : 0);
  let y = cy - tall / 2 + size * 0.98;
  c.textAlign = "center";
  c.fillStyle = o.color ?? INK;
  for (const l of rows) {
    c.fillText(l, x, y, w);
    y += size * 1.28;
  }
  if (!p.years) return;
  c.font = `400 ${small(size)}px ${font}`;
  c.fillStyle = o.color ?? MUTED;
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

/** Father's side to the left, mother's to the right: an old engraving, or a bare grey tree on white paper. */
function branches(c: Ctx, d: PosterCard, w: number, h: number) {
  const f = frameWidth(d.frame ?? "none", w, h);
  const k = w / 3508; // seven generations are drawn on a larger sheet
  const plain = d.design === "classic";
  const ink = plain ? "#1f1f1f" : "#3f2f1b";
  if (plain) {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, w, h);
  } else paper(c, w, h, ["#fdf8ec", "#f9f0dd", "#efe0c2"], 0.05);
  const edge = f + 60 * k;
  const generations = generationsOf(d);
  if (plain) drawTree(c, w / 2, h - edge - 90 * k, (h - edge * 2 - 600 * k) / 1.08, BARE_TREE, { seed: 21, spread: 0.7 });
  else drawTree(c, w / 2, h - edge - 150 * k, h - edge * 2 - 60 * k, SEPIA_TREE, { seed: 21, spread: 0.7, alpha: 0.85 });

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
  c.strokeStyle = ink;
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
    c.fillStyle = plain ? "#ffffff" : p ? "#ecdcba" : "rgba(246,236,213,0.95)";
    c.fill();
    c.lineWidth = line * 0.7;
    c.stroke();
    const size = ([56, 50, 46, 42, 38, 33, 27][b.g] ?? 26) * k * (1 + Math.max(0, 5 - generations) * 0.1);
    // an empty place stays empty, so that it can be filled in by hand
    if (p) person(c, p, b.x, b.y, b.w - 26 * k, b.h - (b.g > 5 ? 12 : 30) * k, size, { rows: b.g > 5 ? 1 : b.g > 4 ? 2 : 3, font: DISPLAY });
  });

  // the title in the crown, above the parents: on a plate, or plainly on the white sheet
  const pw = Math.min(1150 * k, columns > 1 ? 2 * (middle + colW) - 60 * k : w * 0.5);
  if (plain) {
    const y = text(c, d.title, w / 2, edge - 20 * k, { size: 120 * k, width: pw, color: "#1f1f1f", max: 2 });
    text(c, d.subtitle, w / 2, y + 10 * k, { size: 40 * k, width: pw, color: "#4a4a4a", max: 2 });
    return;
  }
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

/** Only the ancestors the family knows, over a pale tree, for a wall: 36 by 24 inches. */
async function wall(c: Ctx, d: PosterCard, w: number, h: number) {
  const f = frameWidth(d.frame ?? "none", w, h);
  c.fillStyle = "#fdf8ea";
  c.fillRect(0, 0, w, h);
  const image = new Image();
  image.src = greenTree;
  await image.decode();
  const tall = h * 0.66;
  const wide = Math.min(w * 0.78, tall * 1.7); // drawn a little wider than it grew, to stand behind the whole family
  c.globalAlpha = 0.4;
  c.drawImage(image, (w - wide) / 2, h - f - 170 - tall, wide, tall);
  c.globalAlpha = 1;
  const edge = f + 105;
  c.strokeStyle = "#c9ae72";
  c.lineWidth = 7;
  c.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  c.lineWidth = 2.5;
  c.strokeRect(edge + 24, edge + 24, w - edge * 2 - 48, h - edge * 2 - 48);
  corners(c, edge + 40, edge + 40, w - edge * 2 - 80, h - edge * 2 - 80, 250);
  let y = text(c, d.title, w / 2, edge + 70, { size: 215, width: w * 0.66, color: "#793d2d", max: 1 });
  y = text(c, d.subtitle, w / 2, y + 26, { size: 78, width: w * 0.66, color: "#253c31", max: 1 });

  const t = knownTree(d.slots, WALL_COLUMNS, 8);
  const area = { x: edge + 110, y: y + 130, w: w - edge * 2 - 220, h: h - edge - 100 - (y + 130) };
  const colW = area.w / t.columns;
  const rowH = Math.min(area.h / t.generations, 480);
  const boxH = Math.min(rowH * 0.62, 250);
  const top = area.y + (area.h - rowH * t.generations) / 2;
  const at = new Map(
    t.nodes.map((n) => [n.slot, { ...n, x: area.x + n.column * colW, y: top + (t.generations - 1 - n.generation) * rowH + (rowH - boxH) / 2, w: Math.min(t.room[n.generation]! * colW - 44, 1120) }]),
  );
  c.strokeStyle = "#a67a37";
  c.lineCap = "butt";
  c.lineWidth = 9;
  c.beginPath();
  for (const n of at.values()) {
    const above = n.parents.map((s) => at.get(s)!);
    if (!above.length) continue;
    const mid = n.y - (rowH - boxH) / 2;
    for (const p of above) {
      c.moveTo(p.x, p.y + boxH);
      c.lineTo(p.x, mid);
      c.lineTo(n.x, mid);
    }
    c.moveTo(n.x, mid - 4.5);
    c.lineTo(n.x, n.y);
  }
  c.stroke();
  for (const n of at.values()) {
    const first = n.slot === 0;
    c.beginPath();
    c.roundRect(n.x - n.w / 2, n.y, n.w, boxH, 28);
    c.fillStyle = first ? "#253c31" : "#fffbee";
    c.fill();
    c.lineWidth = 6;
    c.stroke();
    person(c, d.slots[n.slot]!, n.x, n.y + boxH / 2, n.w - 50, boxH - 24, 84, { rows: 3, font: DISPLAY, weight: 600, color: first ? "#fffbee" : "#253c31" });
  }
}

/** Draws a poster in one of these designs, with its picture frame on top. */
export async function drawPosterDesign(c: Ctx, d: PosterCard, w: number, h: number) {
  if (d.design === "heirloom") heirloom(c, d, w, h);
  else if (d.design === "branches" || d.design === "classic") branches(c, d, w, h);
  else if (d.design === "wall") await wall(c, d, w, h);
  else fan(c, d, w, h);
  pictureFrame(c, w, h, d.frame ?? "none");
}
