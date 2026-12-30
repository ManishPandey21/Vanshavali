import type { GraphOut } from "../api/types";
import { fanPlan, type FanKind } from "./colourFan";
import { WALL_COLUMNS, knownTree } from "./knownTree";
import { DISPLAY, GOLD, KUMKUM, MUTED, PAPER, SANS, lines, text, type Ctx } from "./canvasText";

/**
 * Pictures a family can send on WhatsApp (UX audit C7 and feature 4). They are drawn in the
 * browser from what the reader already sees; nothing is uploaded and no public link is made.
 */

export interface RelationshipCard {
  kind: "relationship";
  /** the relative, then the person they are related to */
  person: string;
  of: string;
  /** "is Aarav's" between the two names; the relation in one or two languages */
  lead: string;
  relation: string;
  alsoCalled: string | null;
  /** names along the way, in order; someone hidden is already replaced by a neutral word */
  path: string[];
}
export interface GreetingCard {
  kind: "greeting";
  tone: "joy" | "remembrance";
  title: string;
  name: string;
  line: string;
  from: string;
}
export interface PosterPerson {
  name: string;
  /** years, only for people who have died */
  years: string | null;
}
export interface PosterCard {
  kind: "poster";
  title: string;
  subtitle: string;
  /** The person, two parents, four grandparents … up to 31 places (slot n's parents are 2n+1 and 2n+2) */
  slots: (PosterPerson | null)[];
  blank: string;
  design?: PosterDesign;
  /** a picture frame printed around the sheet, for a poster that will hang without one */
  frame?: PosterFrame;
  /** for the colour fans: how many rings, and the ancestors named below them */
  fan?: { rings: number; brand: string; lines: { label: string; steps: string[] }[] };
}
export const POSTER_DESIGNS = ["simple", "classic", "heirloom", "branches", "fan", "wall", "half", "wide", "circle"] as const;
export type PosterDesign = (typeof POSTER_DESIGNS)[number];
export const POSTER_FRAMES = ["none", "teak", "dark", "gold"] as const;
export type PosterFrame = (typeof POSTER_FRAMES)[number];
/** How many generations each design has room for. */
export const POSTER_ROOM: Record<PosterDesign, number> = { simple: 5, heirloom: 5, classic: 6, branches: 7, fan: 6, wall: 8, half: 8, wide: 6, circle: 6 };
export type Card = RelationshipCard | GreetingCard | PosterCard;

/**
 * Up to `generations` generations above and including a person, from an ancestors graph; a generation in which
 * nobody is recorded is left out. A father takes the
 * first place of a pair and a mother the second; when that is not recorded, the free place.
 * Living people are named without any date.
 */
export function posterSlots(graph: GraphOut, hiddenName: string, generations = 5): (PosterPerson | null)[] {
  const size = 2 ** generations - 1;
  const slots: (PosterPerson | null)[] = Array(size).fill(null);
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const parents = new Map<string, string[]>();
  for (const e of graph.edges) {
    // edges run from parent to child; unions are not edges between generations
    const [p, c] = [nodes.get(e.source), nodes.get(e.target)];
    if (!p || !c || p.generation === c.generation) continue;
    parents.set(e.target, [...new Set([...(parents.get(e.target) ?? []), e.source])]);
  }
  const place = (id: string, slot: number) => {
    const node = nodes.get(id);
    if (!node || slot >= size) return;
    const p = node.person;
    const dead = p?.profile_status === "deceased";
    const years = dead && (p.birth_year || p.death_year) ? `${p.birth_year ?? "?"} – ${p.death_year ?? "?"}` : null;
    slots[slot] = { name: p && !node.hidden ? p.display_name : hiddenName, years };
    const pair: (string | undefined)[] = [undefined, undefined];
    const rest: string[] = [];
    for (const pid of parents.get(id) ?? []) {
      const at = nodes.get(pid)?.person?.sex_at_birth === "female" ? 1 : nodes.get(pid)?.person?.sex_at_birth === "male" ? 0 : -1;
      if (at >= 0 && !pair[at]) pair[at] = pid;
      else rest.push(pid);
    }
    for (const pid of rest) {
      const free = pair.indexOf(undefined);
      if (free >= 0) pair[free] = pid;
    }
    pair.forEach((pid, i) => pid && place(pid, 2 * slot + 1 + i));
  };
  place(graph.root_id, 0);
  let filled = size;
  while (filled > 1 && !slots[filled - 1]) filled--;
  return slots.slice(0, 2 ** posterGenerations(filled) - 1);
}

/** How many generations a sheet with this many places needs. */
export function posterGenerations(places: number): number {
  return Math.max(1, Math.ceil(Math.log2(places + 1)));
}

function frame(c: Ctx, w: number, h: number) {
  c.fillStyle = PAPER;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = GOLD;
  c.lineWidth = 4;
  c.strokeRect(36, 36, w - 72, h - 72);
  c.lineWidth = 1.5;
  c.strokeRect(50, 50, w - 100, h - 100);
}

function pill(c: Ctx, x: number, y: number, w: number, h: number, fill: string, stroke: string) {
  c.beginPath();
  c.roundRect(x, y, w, h, 16);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = stroke;
  c.lineWidth = 2;
  c.stroke();
}

function drawRelationship(c: Ctx, d: RelationshipCard, w: number, h: number) {
  frame(c, w, h);
  const shown = d.path.length > 5 ? [...d.path.slice(0, 2), "…", ...d.path.slice(-2)] : d.path;
  // a short way leaves room: bring the words down so the card is filled evenly
  let y = text(c, d.person, w / 2, 110 + (5 - shown.length) * 40, { size: 64, width: w - 220, weight: 700, max: 2 });
  y = text(c, d.lead, w / 2, y + 14, { size: 38, width: w - 220, color: MUTED, font: SANS, max: 2 });
  y = text(c, d.relation, w / 2, y + 26, { size: 104, width: w - 200, weight: 700, color: KUMKUM, max: 2 });
  if (d.alsoCalled) y = text(c, d.alsoCalled, w / 2, y + 8, { size: 56, width: w - 220, color: MUTED, max: 2 });
  // the way from one to the other, top to bottom; a long way keeps its two ends
  const step = Math.min(110, (h - 110 - y - 40) / shown.length);
  y += Math.max(40, (h - 90 - y - step * shown.length) / 2);
  shown.forEach((name, i) => {
    if (i > 0) {
      c.fillStyle = GOLD;
      c.fillRect(w / 2 - 1.5, y - (step - 58), 3, step - 58);
    }
    if (name !== "…") pill(c, w / 2 - 270, y, 540, 58, "#fff", GOLD);
    text(c, name, w / 2, y + 2, { size: 30, width: 500, font: SANS, max: 1, weight: i === 0 || i === shown.length - 1 ? 700 : 400 });
    y += step;
  });
}

function drawGreeting(c: Ctx, d: GreetingCard, w: number, h: number) {
  frame(c, w, h);
  const quiet = d.tone === "remembrance";
  const cx = w / 2;
  const cy = 330;
  if (quiet) {
    // a small oil lamp
    c.fillStyle = KUMKUM;
    c.beginPath();
    c.ellipse(cx, cy + 60, 120, 60, 0, 0, Math.PI);
    c.fill();
    c.fillStyle = "#f5cf5e";
    c.beginPath();
    c.moveTo(cx, cy - 100);
    c.quadraticCurveTo(cx + 62, cy + 10, cx, cy + 56);
    c.quadraticCurveTo(cx - 62, cy + 10, cx, cy - 100);
    c.fill();
  } else {
    // a marigold
    for (const [ring, r, color] of [[18, 150, "#d99a0b"], [14, 105, "#f5cf5e"], [9, 58, "#d99a0b"]] as const) {
      c.fillStyle = color;
      for (let i = 0; i < ring; i++) {
        c.save();
        c.translate(cx, cy);
        c.rotate((i / ring) * Math.PI * 2);
        c.beginPath();
        c.ellipse(0, -r * 0.72, r * 0.2, r * 0.36, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
    c.fillStyle = "#9a3412";
    c.beginPath();
    c.arc(cx, cy, 24, 0, Math.PI * 2);
    c.fill();
  }
  let y = text(c, d.title, cx, 540, { size: 58, width: w - 220, color: MUTED, max: 2 });
  y = text(c, d.name, cx, y + 24, { size: 96, width: w - 200, weight: 700, color: KUMKUM, max: 3 });
  if (d.line) text(c, d.line, cx, y + 30, { size: 42, width: w - 260, font: SANS, max: 3 });
  text(c, d.from, cx, h - 200, { size: 38, width: w - 240, color: MUTED, italic: true, max: 2 });
}

function drawPoster(c: Ctx, d: PosterCard, w: number, h: number) {
  frame(c, w, h);
  let top = text(c, d.title, w / 2, 90, { size: 84, width: w - 300, weight: 700, color: KUMKUM, max: 1 });
  top = text(c, d.subtitle, w / 2, top + 4, { size: 40, width: w - 300, color: MUTED, font: SANS, max: 1 });
  const generations = Math.log2(d.slots.length + 1);
  const area = { x: 110, y: top + 60, w: w - 220, h: h - top - 180 };
  const rowH = area.h / generations;
  const big = 1 + (5 - generations) * 0.25; // fewer generations: larger names, the sheet stays full
  const boxH = Math.min(150 * big, rowH * 0.62);
  const at = (slot: number) => {
    const g = Math.floor(Math.log2(slot + 1));
    const i = slot + 1 - 2 ** g;
    const cell = area.w / 2 ** g;
    return { x: area.x + cell * (i + 0.5), y: area.y + (generations - 1 - g) * rowH + (rowH - boxH) / 2, w: Math.min(cell - 12, 420 * big), g };
  };
  c.strokeStyle = GOLD;
  c.lineWidth = 3;
  for (let s = 1; s < d.slots.length; s++) {
    const [a, b] = [at(s), at(Math.floor((s - 1) / 2))];
    const mid = (a.y + boxH + b.y) / 2;
    c.beginPath();
    c.moveTo(a.x, a.y + boxH);
    c.lineTo(a.x, mid);
    c.lineTo(b.x, mid);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  d.slots.forEach((p, s) => {
    const b = at(s);
    pill(c, b.x - b.w / 2, b.y, b.w, boxH, p ? "#fff" : PAPER, p ? GOLD : "#d6cbb8");
    const size = ([40, 38, 32, 25, 21][b.g] ?? 20) * big;
    if (!p) return void text(c, d.blank, b.x, b.y + boxH / 2 - size * 0.95, { size: size * 0.8, width: b.w - 16, color: MUTED, font: SANS, max: 1 });
    c.font = `700 ${size}px ${SANS}`;
    const rows = lines(c, p.name, b.w - 20, 2).length;
    const block = size * 1.35 * rows + (p.years ? size * 1.01 : 0);
    const below = text(c, p.name, b.x, b.y + (boxH - block) / 2 - size * 0.3, { size, width: b.w - 20, weight: 700, font: SANS, max: 2 });
    if (p.years) text(c, p.years, b.x, below, { size: size * 0.75, width: b.w - 16, color: MUTED, font: SANS, max: 1 });
  });
}

export const isFan = (d: PosterDesign | undefined): d is FanKind => d === "half" || d === "wide" || d === "circle";

/** The places a design shows. The wall tree leaves out the oldest generations when they would not fit side by side. */
export function designSlots(design: PosterDesign, graph: GraphOut, hiddenName: string): (PosterPerson | null)[] {
  const slots = posterSlots(graph, hiddenName, POSTER_ROOM[design]);
  if (isFan(design)) {
    // older ancestors stay only where the fan has room to name them
    const { rings, lines } = fanPlan(design, slots);
    return lines.length ? slots : slots.slice(0, 2 ** rings - 1);
  }
  return design === "wall" ? slots.slice(0, 2 ** knownTree(slots, WALL_COLUMNS, POSTER_ROOM.wall).generations - 1) : slots;
}

/** Width and height in pixels: A3 at 300 dots per inch, and larger for seven generations. */
export function pictureSize(card: Card): [number, number] {
  if (card.kind !== "poster") return [1080, 1350];
  if (card.design === "fan") return [2480, 3508];
  if (card.design === "circle") return [4000, 4000]; // 24 by 24 inches
  if (card.design === "wall" || isFan(card.design)) return [4950, 3300]; // 36 by 24 inches
  return card.slots.length > 63 ? [4600, 3252] : [3508, 2480]; // 15 million pixels: iOS draws up to 16.7
}

/** The picture as a PNG file, or a JPEG for the painted designs, which would be too heavy to send as a PNG. Waits for the faces it needs, so Hindi names are never boxes. */
export async function drawCard(card: Card): Promise<Blob> {
  const [w, h] = pictureSize(card);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no canvas");
  const all = JSON.stringify(card);
  await Promise.all([`400 40px ${DISPLAY}`, `700 40px ${DISPLAY}`, `400 40px ${SANS}`, `700 40px ${SANS}`].map((f) => document.fonts.load(f, all).catch(() => [])));
  let type = "image/png";
  if (card.kind === "relationship") drawRelationship(c, card, w, h);
  else if (card.kind === "greeting") drawGreeting(c, card, w, h);
  else {
    if (isFan(card.design)) {
      await (await import("./colourFanCanvas")).drawColourFan(c, { ...card, design: card.design }, w, h);
      type = "image/jpeg";
    } else if (card.design && card.design !== "simple") {
      await (await import("./posters")).drawPosterDesign(c, card, w, h);
      type = "image/jpeg";
    } else {
      drawPoster(c, card, w, h);
      if (card.frame && card.frame !== "none") (await import("./posterArt")).pictureFrame(c, w, h, card.frame);
    }
  }
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("no picture"))), type, 0.92));
}
