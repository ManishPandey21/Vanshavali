import type { Ctx } from "./canvasText";

/**
 * The drawn parts of the framed vanshavali: old paper, a grown tree, gilt ornaments and picture frames.
 * Everything is drawn by this file at print size, so there is no image to download or license, and the
 * same seed always gives the same tree.
 */

type P = { x: number; y: number };
interface Limb {
  /** centre line with half the width at each point */
  pts: (P & { r: number })[];
}
interface Tree {
  limbs: Limb[];
  /** where leaves grow: a place, the direction of the twig and how far out it is (0 to 1) */
  buds: (P & { a: number; out: number })[];
}
export interface TreeLook {
  bark: string;
  dark: string;
  light: string;
  leaves: readonly string[];
  vein: string;
  /** leaves on each bud, and their length relative to the tree's height */
  leafCount: number;
  leafSize: number;
  blossom?: string;
  /** a plain shape against the light: no furrows, no leaves, only fine twigs */
  bare?: boolean;
}

export const GREEN_TREE: TreeLook = {
  bark: "#9a7a5b",
  dark: "#4f3825",
  light: "#d3b796",
  leaves: ["#8d9a5b", "#a3ad72", "#76884c", "#b7bd8a", "#93a06a"],
  vein: "#5b6a38",
  leafCount: 0.8,
  leafSize: 0.03,
  blossom: "#f0c4a2",
};
export const SEPIA_TREE: TreeLook = {
  bark: "#b0905f",
  dark: "#5f4522",
  light: "#e0caa0",
  leaves: ["#b69b6c", "#a58857", "#c7b086", "#94784a"],
  vein: "#7d6236",
  leafCount: 2.2,
  leafSize: 0.017,
};
export const BOTANICAL_TREE: TreeLook = {
  bark: "#a2805c",
  dark: "#5a4028",
  light: "#d2b48d",
  leaves: ["#6f8248", "#8a9a5a", "#566c3a", "#a2ab6c", "#7c8d50"],
  vein: "#40532a",
  leafCount: 1.7,
  leafSize: 0.042,
};

export const BARE_TREE: TreeLook = { bark: "#b9b9b9", dark: "#b9b9b9", light: "#b9b9b9", leaves: [], vein: "#b9b9b9", leafCount: 0, leafSize: 0.03, bare: true };

/** Small repeatable random numbers (mulberry32). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grown = new Map<string, Tree>();

/**
 * Grows a tree towards points scattered through its crown (space colonisation), one unit tall with the
 * foot of the trunk at 0,0 and y going up. `spread` is half the crown's width.
 */
function grow(seed: number, spread: number): Tree {
  const key = `${seed}/${spread}`;
  const known = grown.get(key);
  if (known) return known;
  const rnd = random(seed);
  const STEP = 0.016;
  const TRUNK = 0.27;
  const goals: (P & { near: number; d: number })[] = [];
  while (goals.length < 1700) {
    const [u, v] = [rnd() * 2 - 1, rnd() * 2 - 1];
    if (u * u + v * v > 1) continue;
    // a wide crown whose underside is hollow in the middle, so the trunk stays free
    const [x, y] = [u * spread, 0.64 + v * 0.35];
    if (y < 0.36 + 0.14 * Math.max(0, 1 - Math.abs(x) / (spread * 0.42))) continue;
    goals.push({ x, y, near: 0, d: Infinity });
  }
  const nodes: (P & { up: number; kids: number[] })[] = [{ x: 0, y: 0, up: -1, kids: [] }];
  const add = (x: number, y: number, up: number) => {
    nodes.push({ x, y, up, kids: [] });
    const i = nodes.length - 1;
    nodes[up]!.kids.push(i);
    for (const g of goals) {
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < g.d) [g.d, g.near] = [d, i];
    }
    return i;
  };
  let top = 0;
  for (let y = STEP; y <= TRUNK; y += STEP) top = add(Math.sin(y * 9) * 0.006, y, top);
  // first boughs, so that the crown opens like a banyan instead of a broom
  for (const [a, n] of [[0.62, 9], [1.12, 10], [2.0, 10], [2.5, 9]] as const) {
    let at = top;
    for (let i = 0; i < n; i++) at = add(nodes[at]!.x + Math.cos(a + (rnd() - 0.5) * 0.3) * STEP, nodes[at]!.y + Math.sin(a + (rnd() - 0.5) * 0.3) * STEP, at);
  }
  for (let round = 0; round < 220 && goals.length; round++) {
    const pull = new Map<number, P>();
    for (const g of goals) {
      const n = nodes[g.near]!;
      const p = pull.get(g.near) ?? { x: 0, y: 0 };
      p.x += (g.x - n.x) / g.d;
      p.y += (g.y - n.y) / g.d;
      pull.set(g.near, p);
    }
    let moved = false;
    for (const [i, p] of pull) {
      const n = nodes[i]!;
      const len = Math.hypot(p.x, p.y);
      if (len < 0.05 || n.kids.length > 2) {
        for (const g of goals) if (g.near === i) g.d = 0; // cannot be reached: give it up
        continue;
      }
      const [x, y] = [n.x + (p.x / len) * STEP + (rnd() - 0.5) * STEP * 0.7, n.y + (p.y / len) * STEP + (rnd() - 0.5) * STEP * 0.7];
      if (n.kids.some((k) => Math.hypot(nodes[k]!.x - x, nodes[k]!.y - y) < STEP * 0.5)) {
        for (const g of goals) if (g.near === i) g.d = 0;
        continue;
      }
      add(x, y, i);
      moved = true;
    }
    for (let i = goals.length - 1; i >= 0; i--) if (goals[i]!.d < 0.021) goals.splice(i, 1);
    if (!moved) break;
  }
  // a limb is as thick as all it carries
  const area = nodes.map(() => 0);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]!;
    if (!n.kids.length) area[i] = 1;
    if (n.up >= 0) area[n.up]! += area[i]!;
  }
  const scale = 0.054 / area[0]! ** (1 / 2.05);
  const radius = (i: number) => {
    const r = Math.max(0.0008, area[i]! ** (1 / 2.05) * scale);
    return r * (1 + 0.6 * Math.max(0, 1 - nodes[i]!.y / 0.13) ** 2); // the foot widens
  };
  const limbs: Limb[] = [];
  const buds: Tree["buds"] = [];
  /** A short, bending shoot to one side, with buds along it. */
  const twig = (x: number, y: number, a: number) => {
    a += (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.75);
    const bend = (rnd() - 0.5) * 0.3;
    const n = 5 + Math.floor(rnd() * 5);
    const pts: Limb["pts"] = [{ x, y, r: 0.0024 }];
    for (let i = 1; i <= n; i++) {
      a += bend + (rnd() - 0.5) * 0.25;
      x += Math.cos(a) * 0.011;
      y += Math.sin(a) * 0.011;
      pts.push({ x, y, r: 0.0024 * (1 - i / (n + 1)) + 0.0004 });
      if (i > 1) buds.push({ x, y, a, out: Math.min(1, Math.hypot(x / spread, (y - 0.6) / 0.38)) });
    }
    limbs.push({ pts });
  };
  const starts: [number, number][] = [[-1, 1]];
  while (starts.length) {
    const [from, first] = starts.pop()!;
    const pts: Limb["pts"] = [];
    if (from >= 0) pts.push({ x: nodes[from]!.x, y: nodes[from]!.y, r: Math.min(radius(from), radius(first) * 1.5) });
    for (let i: number | undefined = first; i !== undefined; ) {
      const n: (typeof nodes)[number] = nodes[i]!;
      pts.push({ x: n.x, y: n.y, r: radius(i) });
      const kids: number[] = [...n.kids].sort((a, b) => area[b]! - area[a]!);
      for (const k of kids.slice(1)) starts.push([i, k]);
      const up = nodes[Math.max(0, n.up)]!;
      if (radius(i) < 0.014 && (rnd() < 0.42 || !n.kids.length)) twig(n.x, n.y, Math.atan2(n.y - up.y, n.x - up.x));
      i = kids[0];
    }
    // every twig ends in a point
    const n = pts.length;
    for (let i = Math.max(1, n - 7); i < n; i++) pts[i]!.r = Math.max(0.0005, pts[i]!.r * ((n - i) / 8));
    if (n > 1) limbs.push({ pts: smooth(pts) });
  }
  // roots wander out along the ground, thin quickly and fork
  const root = (x: number, y: number, a: number, r: number, len: number, depth: number) => {
    const pts: Limb["pts"] = [{ x, y, r }];
    const n = Math.max(6, Math.round(len / 0.014));
    const side = Math.cos(a) < 0 ? -1 : 1;
    const swing = rnd() * 6;
    const steep = 0.05 + rnd() * 0.2;
    for (let i = 1; i <= n; i++) {
      const flat = (side > 0 ? -steep : Math.PI + steep) + Math.sin(i * 0.42 + swing) * 0.5;
      a += (flat - a) * 0.3 + (rnd() - 0.5) * 0.25;
      x += Math.cos(a) * 0.014;
      y += Math.sin(a) * 0.014;
      const w = r * (1 - i / n) ** 1.25 + 0.0006;
      pts.push({ x, y, r: w });
      if (depth < 3 && i > 2 && i < n - 3 && rnd() < 0.2) root(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5), w * 0.6, len * (1 - i / n) * (0.55 + rnd() * 0.5), depth + 1);
    }
    limbs.push({ pts: smooth(pts) });
  };
  for (const [x, a, r, len] of [[0.045, -0.5, 0.034, 0.5], [-0.045, Math.PI + 0.5, 0.034, 0.48], [0.03, -0.95, 0.026, 0.34], [-0.03, Math.PI + 0.95, 0.026, 0.36], [0.008, -1.3, 0.022, 0.2], [-0.012, Math.PI + 1.25, 0.022, 0.22]] as const)
    root(x, 0.05, a, r, len, 0);
  limbs.sort((a, b) => a.pts[0]!.r - b.pts[0]!.r); // the trunk last, over its boughs and roots
  const behind = limbs.length;
  for (const [x, a, r, len] of [[0.036, -1.15, 0.03, 0.3], [-0.036, Math.PI + 1.15, 0.03, 0.28], [0.004, -1.45, 0.03, 0.17]] as const) root(x, 0.075, a, r, len, 1);
  limbs.push(...limbs.splice(behind).reverse()); // but these grow in front of it
  const tree = { limbs, buds };
  grown.set(key, tree);
  return tree;
}

function smooth(pts: Limb["pts"]): Limb["pts"] {
  let out = pts;
  for (let k = 0; k < 3; k++)
    out = out.map((p, i) => {
      const [a, b] = [out[i - 1], out[i + 1]];
      return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4, r: (a.r + 2 * p.r + b.r) / 4 } : p;
    });
  return out;
}

function through(c: Ctx, pts: P[], start: boolean) {
  if (start) c.moveTo(pts[0]!.x, pts[0]!.y);
  else c.lineTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i]!.x, pts[i]!.y, (pts[i]!.x + pts[i + 1]!.x) / 2, (pts[i]!.y + pts[i + 1]!.y) / 2);
  const end = pts[pts.length - 1]!;
  c.lineTo(end.x, end.y);
}

/** A line beside a limb's centre, `f` of the way from the centre (0) to its edge (1 or -1). */
function beside(pts: Limb["pts"], f: number): P[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - ((b.y - a.y) / len) * p.r * f, y: p.y + ((b.x - a.x) / len) * p.r * f };
  });
}

function drawLimb(c: Ctx, limb: Limb, look: TreeLook, rnd: () => number, unit: number) {
  const { pts } = limb;
  c.beginPath();
  through(c, beside(pts, 1), true);
  through(c, beside(pts, -1).reverse(), false);
  c.closePath();
  c.fillStyle = look.bark;
  c.fill();
  if (look.bare) return;
  const thick = Math.max(...pts.map((p) => p.r));
  if (thick < unit * 0.0028) return;
  // furrows of the bark, as an engraver would cut them: light on one side, dark on the other
  const cuts = Math.min(46, Math.round((thick / unit) * 760));
  c.lineCap = "round";
  for (let i = 0; i < cuts; i++) {
    const f = ((i + rnd()) / cuts) * 1.9 - 0.95;
    const from = Math.floor(rnd() * pts.length * 0.75);
    const part = pts.slice(from, from + 3 + Math.ceil(rnd() * pts.length * 0.6));
    if (part.length < 3) continue;
    const wave = beside(part, f).map((p, k) => ({ x: p.x + Math.sin(k * 0.9 + i) * part[k]!.r * 0.035, y: p.y }));
    // f runs across the limb: which side is in shade depends on where the limb is heading
    const [a, b] = [part[0]!, part[part.length - 1]!];
    const shade = b.y < a.y ? -f : f * Math.sign(b.x - a.x || 1);
    c.strokeStyle = shade < -0.25 ? look.light : look.dark;
    c.globalAlpha = shade < -0.25 ? 0.5 : 0.22 + 0.4 * Math.max(0, shade);
    c.lineWidth = unit * (0.0006 + rnd() * 0.0013);
    c.beginPath();
    through(c, wave, true);
    c.stroke();
  }
  c.globalAlpha = 0.8;
  c.strokeStyle = look.dark;
  c.lineWidth = unit * 0.0011;
  for (const side of [1, -1]) {
    c.beginPath();
    through(c, beside(pts, side), true);
    c.stroke();
  }
  c.globalAlpha = 1;
}

export function leaf(c: Ctx, x: number, y: number, a: number, len: number, fill: string, vein: string) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(len * 0.25, -len * 0.3, len * 0.65, -len * 0.26, len, 0);
  c.bezierCurveTo(len * 0.65, len * 0.26, len * 0.25, len * 0.3, 0, 0);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = vein;
  c.lineWidth = Math.max(0.8, len * 0.022);
  c.globalAlpha *= 0.6;
  c.stroke();
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(len * 0.92, 0);
  if (len > 34)
    for (const t of [0.25, 0.42, 0.59]) {
      c.moveTo(len * t, 0);
      c.lineTo(len * (t + 0.16), -len * 0.13);
      c.moveTo(len * t, 0);
      c.lineTo(len * (t + 0.16), len * 0.13);
    }
  c.stroke();
  c.restore();
}

function blossom(c: Ctx, x: number, y: number, r: number, color: string, turn: number) {
  for (let i = 0; i < 5; i++) {
    c.save();
    c.translate(x, y);
    c.rotate(turn + (i / 5) * Math.PI * 2);
    c.beginPath();
    c.ellipse(0, -r * 0.6, r * 0.36, r * 0.5, 0, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = "#b9764f";
    c.lineWidth = Math.max(0.8, r * 0.04);
    c.stroke();
    c.restore();
  }
  c.beginPath();
  c.arc(x, y, r * 0.22, 0, Math.PI * 2);
  c.fillStyle = "#c58a2c";
  c.fill();
}

/** A tree with its foot at x,y. */
export function drawTree(c: Ctx, x: number, y: number, height: number, look: TreeLook, o: { seed?: number; spread?: number; alpha?: number } = {}) {
  const { seed = 7, spread = 0.72 } = o;
  const tree = grow(seed, spread);
  const rnd = random(seed + 1);
  // the tree is painted on its own sheet, so that a pale tree does not show its limbs through each other
  const w = Math.ceil(height * (spread * 2 + 0.3));
  const h = Math.ceil(height * 1.36);
  const sheet = document.createElement("canvas");
  sheet.width = w;
  sheet.height = h;
  const s = sheet.getContext("2d");
  if (!s) return;
  const [ox, oy] = [w / 2, height * 1.12];
  const at = (p: P) => ({ x: ox + p.x * height, y: oy - p.y * height });
  const leaves = (back: boolean) => {
    for (const b of tree.buds) {
      const n = Math.floor(look.leafCount * (back ? 0.4 : 0.6) * (0.55 + b.out * 0.6) + rnd());
      const p = at(b);
      for (let i = 0; i < n; i++) {
        const a = -b.a + (rnd() - 0.5) * 2.7;
        const len = height * look.leafSize * (0.65 + rnd() * 0.6);
        s.globalAlpha = back ? 0.55 : 0.95;
        leaf(s, p.x + (rnd() - 0.5) * len, p.y + (rnd() - 0.5) * len, a, len, look.leaves[Math.floor(rnd() * look.leaves.length)]!, look.vein);
      }
      if (!back && look.blossom && rnd() < 0.012) blossom(s, p.x, p.y, height * 0.016, look.blossom, rnd() * 6);
    }
    s.globalAlpha = 1;
  };
  leaves(true);
  for (const limb of tree.limbs) drawLimb(s, { pts: limb.pts.map((p) => ({ ...at(p), r: p.r * height })) }, look, rnd, height);
  leaves(false);
  if (look.bare) {
    s.strokeStyle = look.bark;
    s.lineCap = "round";
    const sprig = (x: number, y: number, a: number, len: number, wide: number) => {
      const [bx, by] = [x + Math.cos(a) * len, y + Math.sin(a) * len];
      s.lineWidth = wide;
      s.beginPath();
      s.moveTo(x, y);
      s.quadraticCurveTo(x + Math.cos(a + 0.35) * len * 0.5, y + Math.sin(a + 0.35) * len * 0.5, bx, by);
      s.stroke();
      if (len > height * 0.007) for (const turn of [-0.55, 0.5]) sprig(bx, by, a + turn * (0.6 + rnd() * 0.8), len * (0.5 + rnd() * 0.25), wide * 0.72);
    };
    for (const b of tree.buds) {
      const p = at(b);
      if (rnd() < 0.75) sprig(p.x, p.y, -b.a + (rnd() - 0.5) * 1.6, height * (0.012 + rnd() * 0.014), height * 0.0016);
    }
  }
  c.save();
  c.globalAlpha = o.alpha ?? 1;
  c.drawImage(sheet, x - ox, y - oy);
  c.restore();
  sheet.width = 0; // give the memory back at once: phones have little
}

/** Old paper: warm in the middle, darker to the edges, softly uneven. */
export function paper(c: Ctx, w: number, h: number, tones: readonly [string, string, string], blotch: number) {
  const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  g.addColorStop(0, tones[0]);
  g.addColorStop(0.7, tones[1]);
  g.addColorStop(1, tones[2]);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const rnd = random(11);
  for (let i = 0; i < 260; i++) {
    const [x, y, r] = [rnd() * w, rnd() * h, (0.012 + rnd() * 0.06) * w];
    const b = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = i % 2 ? "168,124,66" : "255,250,235";
    b.addColorStop(0, `rgba(${tone},${blotch})`);
    b.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = b;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

export const GILT = { dark: "#8a6526", mid: "#c39a4c", light: "#f0dca4" } as const;

/** A gilt line: a dark edge with a light core. */
export function gilt(c: Ctx, width: number, path: () => void) {
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const [color, k] of [[GILT.dark, 1], [GILT.mid, 0.7], [GILT.light, 0.22]] as const) {
    c.strokeStyle = color;
    c.lineWidth = width * k;
    c.beginPath();
    path();
    c.stroke();
  }
}

/** A curl that starts at 0,0 going along x and winds in on itself. */
function curl(c: Ctx, size: number, turns = 1.35) {
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = -Math.PI / 2 + t * turns * Math.PI * 2;
    const r = size * 0.5 * (1 - t * 0.86);
    const [x, y] = [size * 0.9 + Math.cos(a) * r, size * 0.5 + Math.sin(a) * r];
    if (i === 0) {
      c.moveTo(0, 0);
      c.quadraticCurveTo(size * 0.45, 0, x, y);
    } else c.lineTo(x, y);
  }
}

/** A small lotus, its foot at 0,0. */
export function lotus(c: Ctx, size: number) {
  for (const a of [-1.15, 1.15, -0.62, 0.62, 0]) {
    c.save();
    c.rotate(a);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(size * 0.34, -size * 0.35, size * 0.2, -size * 0.8, 0, -size);
    c.bezierCurveTo(-size * 0.2, -size * 0.8, -size * 0.34, -size * 0.35, 0, 0);
    c.fillStyle = GILT.mid;
    c.fill();
    c.strokeStyle = GILT.dark;
    c.lineWidth = size * 0.06;
    c.stroke();
    c.restore();
  }
}

/** Runs `draw` at x,y, turned over left to right and top to bottom as asked. */
function mirrored(c: Ctx, x: number, y: number, sx: number, sy: number, draw: () => void) {
  c.save();
  c.translate(x, y);
  c.scale(sx, sy);
  draw();
  c.restore();
}

/** Scrollwork for a corner, growing from 0,0 to the right and down. */
function cornerPiece(c: Ctx, size: number) {
  const w = size * 0.05;
  for (const flip of [false, true]) {
    c.save();
    if (flip) c.transform(0, 1, 1, 0, 0, 0); // the same along the other edge
    gilt(c, w, () => curl(c, size * 0.34));
    c.translate(size * 0.3, 0);
    gilt(c, w * 0.85, () => curl(c, size * 0.26));
    c.translate(size * 0.26, 0);
    gilt(c, w * 0.7, () => curl(c, size * 0.18));
    for (const [x, a, len] of [[-0.42, 0.9, 0.2], [-0.12, 0.8, 0.16], [0.17, 0.35, 0.15]] as const) leaf(c, size * x, size * 0.02, a, size * len, GILT.mid, GILT.dark);
    c.restore();
  }
  c.save();
  c.translate(size * 0.04, size * 0.04);
  c.rotate((Math.PI * 3) / 4);
  lotus(c, size * 0.3);
  c.restore();
}

export function corners(c: Ctx, x: number, y: number, w: number, h: number, size: number) {
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) mirrored(c, cx, cy, sx, sy, () => cornerPiece(c, size));
}

/** A border of running scrolls between two lines. */
export function scrollBorder(c: Ctx, x: number, y: number, w: number, h: number, band: number) {
  gilt(c, band * 0.1, () => c.rect(x, y, w, h));
  gilt(c, band * 0.07, () => c.rect(x + band, y + band, w - band * 2, h - band * 2));
  // a vine that swings from side to side, with a curl and two leaves in every bend
  const run = (len: number) => {
    const n = 2 * Math.round(len / (band * 3.2));
    const step = len / n;
    c.strokeStyle = GILT.mid;
    c.lineWidth = band * 0.075;
    c.beginPath();
    c.moveTo(0, band / 2);
    for (let i = 0; i < n; i++) {
      const d = i % 2 ? 0.95 : 0.05;
      c.bezierCurveTo((i + 0.35) * step, band * d, (i + 0.65) * step, band * d, (i + 1) * step, band / 2);
    }
    c.stroke();
    for (let i = 0; i < n; i++) {
      c.save();
      c.translate((i + 0.08) * step, band / 2);
      if (i % 2) c.scale(1, -1);
      c.strokeStyle = GILT.mid;
      c.beginPath();
      curl(c, band * 0.44, 1.2);
      c.stroke();
      leaf(c, step * 0.5, band * 0.12, 0.75, band * 0.36, GILT.light, GILT.dark);
      leaf(c, step * 0.62, -band * 0.1, 0.5, band * 0.34, GILT.light, GILT.dark);
      c.restore();
    }
  };
  for (const [tx, ty, turn, len] of [[x + band, y, 0, w - band * 2], [x + w, y + band, Math.PI / 2, h - band * 2], [x + w - band, y + h, Math.PI, w - band * 2], [x, y + h - band, -Math.PI / 2, h - band * 2]] as const) {
    c.save();
    c.translate(tx, ty);
    c.rotate(turn);
    run(len);
    c.restore();
  }
}

/** Two curls and a leaf beside a title. */
export function flourish(c: Ctx, x: number, y: number, size: number, side: 1 | -1) {
  mirrored(c, x, y, side, 1, () => {
    gilt(c, size * 0.045, () => curl(c, size * 0.3));
    gilt(c, size * 0.045, () => {
      c.moveTo(size * 0.12, 0);
      c.bezierCurveTo(size * 0.45, -size * 0.22, size * 0.62, size * 0.2, size, 0);
    });
    mirrored(c, size * 0.98, 0, -1, -1, () => gilt(c, size * 0.04, () => curl(c, size * 0.2)));
    leaf(c, size * 0.45, -size * 0.04, -0.7, size * 0.18, GILT.mid, GILT.dark);
    leaf(c, size * 0.62, size * 0.03, 0.6, size * 0.16, GILT.mid, GILT.dark);
  });
}

/** A name plate with hollowed corners. */
export function plaque(c: Ctx, x: number, y: number, w: number, h: number, o: { fill: string; line: number; crest?: boolean }) {
  const shape = (inset: number, r: number) => {
    const [l, t, R, b] = [x + inset, y + inset, x + w - inset, y + h - inset];
    c.moveTo(l + r, t);
    c.lineTo(R - r, t);
    c.arc(R, t, r, Math.PI, Math.PI / 2, true);
    c.lineTo(R, b - r);
    c.arc(R, b, r, -Math.PI / 2, Math.PI, true);
    c.lineTo(l + r, b);
    c.arc(l, b, r, 0, -Math.PI / 2, true);
    c.lineTo(l, t + r);
    c.arc(l, t, r, Math.PI / 2, 0, true);
    c.closePath();
  };
  const r = Math.min(w, h) * 0.13;
  c.save();
  c.shadowColor = "rgba(70,45,15,0.35)";
  c.shadowBlur = o.line * 3;
  c.shadowOffsetY = o.line;
  c.beginPath();
  shape(0, r);
  c.fillStyle = o.fill;
  c.fill();
  c.restore();
  gilt(c, o.line, () => shape(0, r));
  c.strokeStyle = GILT.mid;
  c.lineWidth = Math.max(1, o.line * 0.25);
  c.beginPath();
  shape(o.line * 1.5, r);
  c.stroke();
  if (!o.crest) return;
  const size = Math.min(h * 0.24, w * 0.12);
  for (const [cy, sy] of [[y, 1], [y + h, -1]] as const) {
    mirrored(c, x + w / 2, cy, 1, sy, () => {
      for (const s of [1, -1]) mirrored(c, 0, 0, s, -1, () => gilt(c, o.line * 0.7, () => curl(c, size * 0.8)));
      lotus(c, size);
    });
  }
}

export type FrameStyle = "none" | "teak" | "dark" | "gold";
const FRAMES = {
  teak: { wood: ["#6b4226", "#8a5a34", "#4a2b17"], grain: "rgba(40,20,8,0.28)", lip: true },
  dark: { wood: ["#2b2623", "#3d3632", "#161311"], grain: "rgba(0,0,0,0.3)", lip: false },
  gold: { wood: ["#b98c3c", "#e2c277", "#86611f"], grain: "rgba(110,75,20,0.16)", lip: true },
} as const;

/** How wide a frame is on a sheet of this size; nothing when there is none. */
export const frameWidth = (style: FrameStyle, w: number, h: number) => (style === "none" ? 0 : Math.round(Math.min(w, h) * 0.034));

/** A picture frame printed around the sheet: four mitred lengths of moulding with a shadow inside. */
export function pictureFrame(c: Ctx, w: number, h: number, style: FrameStyle) {
  if (style === "none") return;
  const f = FRAMES[style];
  const b = frameWidth(style, w, h);
  const rnd = random(5);
  for (const [tx, ty, turn, len] of [[0, 0, 0, w], [w, 0, Math.PI / 2, h], [w, h, Math.PI, w], [0, h, -Math.PI / 2, h]] as const) {
    c.save();
    c.translate(tx, ty);
    c.rotate(turn);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(len, 0);
    c.lineTo(len - b, b);
    c.lineTo(b, b);
    c.closePath();
    c.clip();
    const g = c.createLinearGradient(0, 0, 0, b);
    g.addColorStop(0, f.wood[2]);
    g.addColorStop(0.18, f.wood[0]);
    g.addColorStop(0.45, f.wood[1]);
    g.addColorStop(0.8, f.wood[0]);
    g.addColorStop(1, f.wood[2]);
    c.fillStyle = g;
    c.fillRect(0, 0, len, b);
    c.strokeStyle = f.grain;
    for (let i = 0; i < len / 14; i++) {
      const [x, y, l] = [rnd() * len, rnd() * b, (0.5 + rnd() * 3) * b];
      c.lineWidth = b * (0.006 + rnd() * 0.02);
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + l * 0.3, y + b * 0.03, x + l * 0.6, y - b * 0.03, x + l, y);
      c.stroke();
    }
    if (f.lip) {
      // a beaded gilt lip next to the picture
      const lip = c.createLinearGradient(0, b * 0.8, 0, b);
      lip.addColorStop(0, GILT.dark);
      lip.addColorStop(0.45, GILT.light);
      lip.addColorStop(1, GILT.dark);
      c.fillStyle = lip;
      c.fillRect(0, b * 0.8, len, b * 0.2);
      c.fillStyle = "rgba(90,60,15,0.5)";
      for (let x = 0; x < len; x += b * 0.22) c.fillRect(x, b * 0.8, b * 0.035, b * 0.2);
    }
    c.restore();
    // the joint at the corner
    c.strokeStyle = "rgba(0,0,0,0.45)";
    c.lineWidth = Math.max(1, b * 0.02);
    c.beginPath();
    c.save();
    c.translate(tx, ty);
    c.rotate(turn);
    c.moveTo(0, 0);
    c.lineTo(b, b);
    c.restore();
    c.stroke();
  }
  // the frame's shadow on the paper
  const d = b * 0.45;
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, b, 0, b + d, b, b, w - 2 * b, d], [b, 0, b + d, 0, b, b, d, h - 2 * b]] as const) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(40,22,8,0.42)");
    g.addColorStop(1, "rgba(40,22,8,0)");
    c.fillStyle = g;
    c.fillRect(rx, ry, rw, rh);
  }
}
