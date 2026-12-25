/**
 * Draws the pictures of the public pages: the family album on the home page (a desktop and a phone
 * composition), the three ritual plates on /guides and the WhatsApp link preview. Everything is an
 * original drawing made of the SVG in this file: no photograph, no stock art, no other brand, and
 * the people are nobody in particular.
 *
 *   node scripts/build-landing-art.mjs [outDir]     (from frontend/; writes into public/ by default)
 *
 * Needs the Chromium that the e2e suite uses; set VSH_E2E_CHROMIUM_PATH if it is somewhere else.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, "../../e2e/package.json"))("@playwright/test");
const out = resolve(process.argv[2] ?? join(here, "../public"));

const font = (pkg, file) => `url(data:font/woff2;base64,${readFileSync(join(here, `../node_modules/@fontsource/${pkg}/files/${file}`)).toString("base64")}) format("woff2")`;
const FONTS = `
@font-face{font-family:"Art Deva";font-weight:600;src:${font("noto-serif-devanagari", "noto-serif-devanagari-devanagari-600-normal.woff2")}}
@font-face{font-family:"Art Serif";font-weight:700;src:${font("noto-serif", "noto-serif-latin-700-normal.woff2")}}
@font-face{font-family:"Art Sans";font-weight:400;src:${font("noto-sans", "noto-sans-latin-400-normal.woff2")}}
@font-face{font-family:"Art Sans Deva";font-weight:500;src:${font("noto-sans-devanagari", "noto-sans-devanagari-devanagari-500-normal.woff2")}}`;

const INK = "#4b2c1a";
const RUST = "#9a3412";

/** Deterministic jitter, so the pictures come out the same every time. */
function rng(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const n = (v) => Math.round(v * 10) / 10;

const DEFS = `
<filter id="paper" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency=".012 .018" numOctaves="4" seed="4" result="big"/>
  <feColorMatrix in="big" values="0 0 0 0 .52  0 0 0 0 .34  0 0 0 0 .16  0 0 0 .8 -.36" result="stain"/>
  <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="9" result="fine"/>
  <feColorMatrix in="fine" values="0 0 0 0 .35  0 0 0 0 .22  0 0 0 0 .1  0 0 0 .5 -.2" result="grain"/>
  <feMerge result="m"><feMergeNode in="SourceGraphic"/><feMergeNode in="stain"/><feMergeNode in="grain"/></feMerge>
  <feComposite in="m" in2="SourceGraphic" operator="in"/>
</filter>
<filter id="wobble" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="3"/>
  <feDisplacementMap in="SourceGraphic" scale="4"/>
</filter>
<filter id="print" x="0" y="0" width="100%" height="100%">
  <feGaussianBlur in="SourceGraphic" stdDeviation=".45" result="soft"/>
  <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="21" result="t"/>
  <feColorMatrix in="t" values="0 0 0 0 .2  0 0 0 0 .12  0 0 0 0 .06  0 0 0 .75 -.32" result="g"/>
  <feMerge result="m"><feMergeNode in="soft"/><feMergeNode in="g"/></feMerge>
  <feComposite in="m" in2="SourceGraphic" operator="in"/>
</filter>
<filter id="lift" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="2" dy="5" stdDeviation="5" flood-color="#2b1608" flood-opacity=".42"/></filter>
<filter id="table" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="-3" dy="14" stdDeviation="17" flood-color="#000" flood-opacity=".55"/></filter>
<linearGradient id="page" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f5e8cd"/><stop offset=".55" stop-color="#efdcb9"/><stop offset="1" stop-color="#dfc398"/></linearGradient>
<linearGradient id="mat" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f1e4cc"/></linearGradient>
<radialGradient id="studio" cx=".42" cy=".34" r=".8"><stop offset="0" stop-color="#e6cfac"/><stop offset=".6" stop-color="#bb976d"/><stop offset="1" stop-color="#7a5636"/></radialGradient>
<radialGradient id="vignette" cx=".5" cy=".45" r=".6"><stop offset=".62" stop-color="#3a2110" stop-opacity="0"/><stop offset="1" stop-color="#3a2110" stop-opacity=".55"/></radialGradient>
<linearGradient id="face" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#e6bd92"/><stop offset=".55" stop-color="#cf9d70"/><stop offset="1" stop-color="#a06f48"/></linearGradient>
<linearGradient id="white" x1="0" y1="0" x2="1" y2=".3"><stop offset="0" stop-color="#fbf1dd"/><stop offset="1" stop-color="#cbb492"/></linearGradient>
<linearGradient id="dark" x1="0" y1="0" x2="1" y2=".3"><stop offset="0" stop-color="#5d402b"/><stop offset="1" stop-color="#372213"/></linearGradient>
<linearGradient id="mid" x1="0" y1="0" x2="1" y2=".3"><stop offset="0" stop-color="#a5694a"/><stop offset="1" stop-color="#6d3d27"/></linearGradient>
<clipPath id="oval"><ellipse rx="80" ry="102"/></clipPath>`;

/* ------------------------------------------------------------------ the portraits (sepia, faceless) */
const FACE = `<path d="M-15 10 V44 C-8 54 8 54 15 44 V10 Z" fill="#a5754c"/><path d="M-15 24 C-6 34 8 32 15 20 V32 C6 42 -8 42 -15 34 Z" fill="#6e4629" opacity=".45"/>
<path d="M-29 -26 C-30 -52 30 -52 29 -26 C30 -2 18 21 0 22 C-18 21 -30 -2 -29 -26 Z" fill="url(#face)"/>`;
const EARS = `<ellipse cx="-29" cy="-15" rx="5" ry="9" fill="#c6946a"/><ellipse cx="29" cy="-15" rx="5" ry="9" fill="#8a5c3a"/>`;
const SPECS = `<g fill="none" stroke="#2f1c0f" stroke-width="2"><circle cx="-12" cy="-16" r="9"/><circle cx="12" cy="-16" r="9"/><path d="M-3 -17 H3 M-21 -18 L-28 -20 M21 -18 L28 -20"/></g>`;
const BROWS = `<g fill="#2f1c0f"><circle cx="-11.5" cy="-16.6" r="2.7"/><circle cx="11.5" cy="-16.6" r="2.7"/></g><g fill="none" stroke="#4a2d1a" stroke-width="2" stroke-linecap="round" opacity=".75"><path d="M-18 -27 C-14 -30 -9 -30 -6 -28 M6 -28 C9 -30 14 -30 18 -27"/><path d="M-17 -17 C-14 -21 -9 -21 -6 -17 M6 -17 C9 -21 14 -21 17 -17"/><path d="M-1 -12 L-3 0 C-1 2 2 2 3 1"/></g>`;
const SMILE = `<path d="M-7 9 C-3 12 4 12 8 8" fill="none" stroke="#6b3a24" stroke-width="2" stroke-linecap="round" opacity=".8"/>`;
const BINDI = `<circle cy="-33" r="3" fill="#7c2d12"/>`;
const SHOULDERS = "M-98 116 C-96 70 -62 60 -24 42 C-12 56 12 56 24 42 C62 60 96 70 98 116 Z";
const PALLU = "M-100 116 C-98 82 -74 66 -56 40 C-46 22 -50 0 -48 -24 C-46 -62 -26 -80 0 -80 C28 -80 47 -62 48 -24 C49 0 46 22 56 40 C74 66 98 82 100 116 Z";

const PORTRAIT = {
  dada: `<path d="${SHOULDERS}" fill="url(#white)"/><path d="M-60 116 L-26 50 L-4 116 Z M60 116 L26 50 L6 116 Z" fill="url(#dark)"/>
    ${FACE}${EARS}<path d="M-16 44 L0 58 L16 44 L12 38 H-12 Z" fill="#e9dabd"/><g fill="#6a4a30"><circle cy="70" r="2.4"/><circle cy="86" r="2.4"/></g>
    <path d="M-34 -30 C-52 -56 -34 -88 2 -90 C40 -90 54 -58 35 -29 C20 -43 -18 -45 -34 -30 Z" fill="url(#white)"/>
    <g fill="none" stroke="#9f8259" stroke-width="2" opacity=".85"><path d="M-37 -38 C-20 -62 14 -76 40 -66"/><path d="M-41 -52 C-22 -76 8 -86 30 -80"/><path d="M-30 -33 C-8 -56 24 -60 43 -50"/><path d="M-16 -39 C4 -50 26 -48 38 -40"/></g>
    <path d="M36 -42 C52 -20 50 14 62 40 C52 44 44 36 41 22 C36 0 38 -20 30 -34 Z" fill="#d8c29b"/>
    ${BROWS}<path d="M0 3 C-7 -2 -17 1 -22 9 C-13 11 -5 11 0 7 C5 11 13 11 22 8 C17 0 7 -2 0 3 Z" fill="#f4ead6"/>`,
  dadi: `<path d="${PALLU}" fill="url(#white)"/><path d="M-30 6 C-36 40 -30 70 -10 116 H18 C34 70 38 40 30 6 Z" fill="#8d6040"/>${FACE}
    <path d="M-30 -22 C-32 -56 -16 -62 0 -62 C16 -62 32 -56 30 -22 C24 -40 14 -46 0 -52 C-14 -46 -24 -40 -30 -22 Z" fill="#cfc0a8"/><path d="M0 -61 V-51" stroke="#8a5b3c" stroke-width="1.6"/>
    <path d="M-48 -24 C-46 -62 -26 -80 0 -80 C28 -80 47 -62 48 -24 C49 0 46 22 56 40 M-48 -24 C-50 0 -46 22 -56 40" fill="none" stroke="${RUST}" stroke-width="0"/>
    <path d="M-34 -8 C-38 -48 -22 -66 0 -67 C22 -66 38 -48 34 -8 C36 20 32 50 24 84 L34 88 C44 52 46 22 43 -8 C42 -50 26 -74 0 -75 C-26 -74 -42 -50 -43 -8 C-46 22 -40 52 -30 88 L-20 84 C-30 50 -36 20 -34 -8 Z" fill="#8f3a1c"/>
    ${BROWS}${BINDI}${SMILE}<path d="M-17 44 C-8 60 8 60 17 44" fill="none" stroke="#e9cf8d" stroke-width="3.4" stroke-dasharray="1 4.4" stroke-linecap="round"/>`,
  nana: `<path d="${SHOULDERS}" fill="url(#white)"/>${FACE}${EARS}<path d="M-14 44 L0 62 L14 44" fill="none" stroke="#a98f69" stroke-width="3"/>
    <path d="M-98 116 C-96 72 -60 58 -26 44 C-34 70 -30 94 -22 116 Z" fill="url(#mid)"/><path d="M98 116 C96 72 60 58 26 44 C40 70 34 94 20 116 Z" fill="url(#mid)"/>
    <path d="M-34 -8 C-40 -34 -32 -46 -24 -50 C-27 -40 -27 -28 -27 -16 Z M34 -8 C40 -34 32 -46 24 -50 C27 -40 27 -28 27 -16 Z" fill="#eadcc3"/><path d="M-20 -44 C-8 -50 10 -50 20 -43" stroke="#e7c49c" stroke-width="3" fill="none" opacity=".6"/>
    <g fill="#2f1c0f"><circle cx="-12" cy="-15" r="2.4"/><circle cx="12" cy="-15" r="2.4"/></g>${SPECS}<path d="M-1 -10 L-3 0 C-1 2 2 2 3 1" fill="none" stroke="#4a2d1a" stroke-width="2"/><path d="M0 4 C-6 1 -13 3 -17 8 C-10 10 -4 9 0 7 C4 9 10 10 17 8 C13 3 6 1 0 4 Z" fill="#e8dac0"/><path d="M-5 13 C-2 15 3 15 6 13" stroke="#6b3a24" stroke-width="1.8" fill="none"/>`,
  nani: `<path d="${PALLU}" fill="url(#mid)"/><path d="M-30 6 C-36 40 -30 70 -10 116 H18 C34 70 38 40 30 6 Z" fill="#d9c39d"/>${FACE}
    <path d="M-30 -22 C-32 -56 -16 -62 0 -62 C16 -62 32 -56 30 -22 C24 -40 14 -46 0 -52 C-14 -46 -24 -40 -30 -22 Z" fill="#5a4132"/><path d="M0 -61 V-51" stroke="#c08d62" stroke-width="1.6"/>
    <path d="M-36 -8 C-40 -48 -24 -67 0 -68 C24 -67 40 -48 36 -8 C38 20 34 50 27 84 L32 86 C40 52 42 22 40 -8 C41 -50 26 -72 0 -73 C-26 -72 -41 -50 -40 -8 C-42 22 -38 52 -28 86 L-23 84 C-32 50 -38 20 -36 -8 Z" fill="#e2c47c"/>
    ${BROWS}${BINDI}${SMILE}<circle cx="-25" cy="4" r="3" fill="#e2c47c"/><circle cx="25" cy="4" r="3" fill="#e2c47c"/>`,
  pita: `<path d="${SHOULDERS}" fill="url(#dark)"/>${FACE}${EARS}<path d="M-18 40 L0 66 L18 40 L30 48 L4 116 H-4 L-30 48 Z" fill="url(#white)"/><path d="M-20 40 L-30 50 L-14 62 L0 52 Z M20 40 L30 50 L14 62 L0 52 Z" fill="#fff6e4"/>
    <path d="M-30 48 L-44 62 L-12 110 M30 48 L44 62 L12 110" fill="none" stroke="#7b583c" stroke-width="2.4"/>
    <path d="M-32 -14 C-40 -58 -16 -66 8 -64 C34 -62 38 -40 31 -14 C28 -28 25 -36 14 -42 C-2 -36 -18 -38 -25 -40 C-29 -32 -30 -24 -32 -14 Z" fill="#33200f"/>
    ${BROWS}<path d="M0 4 C-5 0 -12 2 -16 7 C-9 8 -4 8 0 6 C4 8 9 8 16 7 C12 2 5 0 0 4 Z" fill="#3a2413"/><path d="M-5 12 C-2 14 3 14 6 12" stroke="#6b3a24" stroke-width="1.8" fill="none"/>`,
  maa: `<ellipse cx="0" cy="-26" rx="41" ry="42" fill="#33200f"/><path d="M26 0 C46 4 50 28 36 36 C26 34 24 16 22 6 Z" fill="#33200f"/><path d="${SHOULDERS}" fill="url(#mid)"/>${FACE}
    <path d="M-31 -10 C-34 -48 -18 -60 0 -62 C18 -60 34 -48 31 -10 C28 -30 18 -40 0 -50 C-18 -40 -28 -30 -31 -10 Z" fill="#33200f"/><path d="M0 -62 V-50" stroke="#b9472a" stroke-width="2.4"/>
    <path d="M-60 116 C-40 84 -2 76 30 46 C60 56 94 70 98 116 Z" fill="url(#white)"/><path d="M-60 116 C-40 84 -2 76 30 46 L38 49 C10 82 -28 90 -46 116 Z" fill="#8f3a1c"/>
    ${BROWS}${BINDI}${SMILE}<circle cx="-28" cy="4" r="3.4" fill="#e9cf8d"/><circle cx="28" cy="4" r="3.4" fill="#c9a24c"/>`,
  main: `<g transform="translate(0 14)"><path d="M-30 -20 C-50 0 -50 44 -44 62 C-36 66 -30 60 -30 52 C-32 30 -26 10 -22 0 Z M30 -20 C50 0 50 44 44 62 C36 66 30 60 30 52 C32 30 26 10 22 0 Z" fill="#33200f"/>
    <path d="M-84 116 C-82 78 -54 64 -22 46 C-10 58 10 58 22 46 C54 64 82 78 84 116 Z" fill="url(#white)"/>${FACE}
    <path d="M-20 44 L-34 58 L-8 68 L0 54 Z M20 44 L34 58 L8 68 L0 54 Z" fill="#fff6e4"/><path d="M-3 60 H3 L6 100 L0 108 L-6 100 Z" fill="#8f3a1c"/>
    <path d="M-32 -8 C-38 -50 -18 -64 0 -64 C18 -64 38 -50 32 -8 C30 -26 26 -34 18 -38 C6 -32 -6 -32 -18 -38 C-26 -34 -30 -26 -32 -8 Z" fill="#33200f"/>
    ${BROWS}${SMILE}<path d="M-37 40 l-13 -7 v16 z M-37 40 l11 -8 v16 z M37 40 l-11 -8 v16 z M37 40 l13 -7 v16 z" fill="#b9472a"/></g>`,
};

/** A studio print in its cream mount, held by four photo corners, with the kinship word written on the mount. */
function photo({ who, x, y, s = 1, r = 0, label }) {
  const w = 208;
  const h = 292;
  const up = -22; // the print sits above the written word
  const c = 32;
  const corner = `<path d="M0 0 H${c} L0 ${c} Z" fill="#3b2415"/><path d="M5 5 H${c - 13} L5 ${c - 13} Z" fill="none" stroke="#7d5a3a" stroke-width="1.2"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">
    <g filter="url(#lift)"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="3" fill="url(#mat)"/></g>
    <g transform="translate(0 ${up})"><ellipse rx="87" ry="109" fill="none" stroke="#c9a24c" stroke-width="2"/>
    ${
      who
        ? `<g clip-path="url(#oval)"><g filter="url(#print)"><rect x="-100" y="-120" width="200" height="240" fill="url(#studio)"/>${PORTRAIT[who]}<rect x="-100" y="-120" width="200" height="240" fill="url(#vignette)"/></g></g>`
        : `<ellipse rx="80" ry="102" fill="#ead9b8"/><ellipse rx="72" ry="94" fill="none" stroke="${RUST}" stroke-width="2.4" stroke-dasharray="7 8"/><text y="24" text-anchor="middle" font-family="Art Serif" font-size="68" fill="${RUST}">?</text>`
    }</g>
    ${[
      [-w / 2 - 4, -h / 2 - 4, 0],
      [w / 2 + 4, -h / 2 - 4, 90],
      [w / 2 + 4, h / 2 + 4, 180],
      [-w / 2 - 4, h / 2 + 4, 270],
    ]
      .map(([cx, cy, a]) => `<g transform="translate(${cx} ${cy}) rotate(${a})">${corner}</g>`)
      .join("")}
    <text y="${h / 2 - 18}" text-anchor="middle" font-family="Art Deva" font-weight="600" font-size="34" fill="${INK}">${label}</text>
  </g>`;
}

/* ------------------------------------------------------------------ the inked tree */
/** A peepal leaf: a heart with a long drip tip, drawn from its stalk at 0,0. */
const leaf = (x, y, a, s, tone) =>
  `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)}) scale(${n(s)})"><path d="M0 0 C-3 -5 -15 -5 -17 -18 C-19 -31 -8 -37 -3 -45 C-1 -49 0 -56 1 -62 C2 -55 3 -49 5 -45 C10 -37 19 -31 17 -18 C15 -5 3 -5 0 0 Z" fill="${tone}" fill-opacity=".82" stroke="${INK}" stroke-width="1.5"/><path d="M0 6 C-1 -14 0 -34 1 -56 M-.5 -14 C-6 -17 -10 -21 -12 -27 M-.4 -14 C6 -17 10 -21 12 -27 M0 -27 C-4 -29 -6 -32 -8 -35 M0 -27 C4 -29 6 -32 9 -35" fill="none" stroke="${INK}" stroke-width="1" stroke-opacity=".7"/></g>`;

/** A branch: a tapering limb through the points of a cubic, with leaves springing from both sides. */
function limb([p0, p1, p2, p3], w0, w1, rand, leaves = 0, from = 0.25, size = 1) {
  const at = (t, k) => (1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * p1[k] + 3 * (1 - t) * t * t * p2[k] + t ** 3 * p3[k];
  const left = [];
  const right = [];
  const marks = [];
  const N = 26;
  const tone = ["#8f9a5b", "#a9a866", "#c58a3f", "#7f8f55", "#b8753a"];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = at(t, 0);
    const y = at(t, 1);
    const dx = at(Math.min(1, t + 0.01), 0) - at(Math.max(0, t - 0.01), 0);
    const dy = at(Math.min(1, t + 0.01), 1) - at(Math.max(0, t - 0.01), 1);
    const len = Math.hypot(dx, dy) || 1;
    const w = (w0 + (w1 - w0) * t) / 2;
    const nx = (-dy / len) * w;
    const ny = (dx / len) * w;
    left.push(`${n(x + nx)} ${n(y + ny)}`);
    right.unshift(`${n(x - nx)} ${n(y - ny)}`);
  }
  for (let i = 0; i < leaves; i++) {
    const t = from + ((1 - from) * (i + 0.5)) / leaves;
    const x = at(t, 0);
    const y = at(t, 1);
    const heading = (Math.atan2(at(t + 0.01, 1) - at(t - 0.01, 1), at(t + 0.01, 0) - at(t - 0.01, 0)) * 180) / Math.PI + 90;
    const side = i % 2 ? 1 : -1;
    marks.push(leaf(x, y, heading + side * (48 + rand() * 30), size * (0.8 + rand() * 0.45), tone[Math.floor(rand() * tone.length)]));
  }
  const d = `M${left.join(" L")} L${right.join(" L")} Z`;
  return { wood: `<path d="${d}" fill="#7a4f2f" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`, leaves: marks.join("") };
}

/** Double ruled border with a small lotus in each corner, as on an old vanshavali scroll. */
function border(w, h, m = 34) {
  const flower = [-60, -30, 0, 30, 60].map((a) => `<path d="M0 0 C-8 -10 -7 -24 0 -32 C7 -24 8 -10 0 0 Z" transform="rotate(${a})"/>`).join("");
  return `<g fill="none" stroke="${RUST}" stroke-opacity=".75"><rect x="${m}" y="${m}" width="${w - 2 * m}" height="${h - 2 * m}" stroke-width="3"/><rect x="${m + 9}" y="${m + 9}" width="${w - 2 * m - 18}" height="${h - 2 * m - 18}" stroke-width="1.2"/>
  ${[
    [m + 22, m + 22, 135],
    [w - m - 22, m + 22, 225],
    [w - m - 22, h - m - 22, 315],
    [m + 22, h - m - 22, 45],
  ]
    .map(([x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a})" stroke-width="1.6" fill="#c9793f" fill-opacity=".35">${flower}</g>`)
    .join("")}</g>`;
}

const svg = (w, h, body, pad = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}" width="${w + 2 * pad}" height="${h + 2 * pad}"><defs>${DEFS}${WASHES}</defs>${body}</svg>`;

/** The leaf of paper itself, with the edges of the pages beneath it. */
const sheet = (w, h) => `<g filter="url(#table)"><rect x="10" y="12" width="${w}" height="${h}" rx="6" fill="#b08d5e"/></g><rect x="5" y="6" width="${w}" height="${h}" rx="6" fill="#d3b484" stroke="#a07c4c"/><g filter="url(#paper)"><rect width="${w}" height="${h}" rx="6" fill="url(#page)"/></g>`;

/** Desktop: one tall album page. A child at the root, parents on the first fork, grandparents above. */
function album() {
  const W = 1080;
  const H = 1200;
  const r = rng(11);
  const L = [
    limb([[318, 690], [262, 600], [180, 590], [172, 420]], 20, 9, r, 5, 0.3, 1.1),
    limb([[318, 690], [370, 600], [410, 590], [420, 420]], 20, 9, r, 5, 0.3, 1.1),
    limb([[762, 690], [710, 600], [670, 590], [660, 420]], 20, 9, r, 5, 0.3, 1.1),
    limb([[762, 690], [818, 600], [900, 590], [908, 420]], 20, 9, r, 5, 0.3, 1.1),
    limb([[546, 880], [532, 700], [470, 760], [300, 716]], 34, 20, r, 5, 0.3, 1.25),
    limb([[534, 880], [548, 700], [610, 760], [780, 716]], 34, 20, r, 5, 0.3, 1.25),
    limb([[540, 1010], [534, 860], [554, 560], [540, 170]], 50, 4, r, 13, 0.3, 1.3),
  ];
  return svg(
    W,
    H,
    `<g transform="rotate(2.2 540 600)">${sheet(W, H)}${border(W, H)}
    <g filter="url(#wobble)">${L.map((b) => b.wood).join("")}${L.map((b) => b.leaves).join("")}</g>
    <text x="540" y="132" text-anchor="middle" font-family="Art Deva" font-weight="600" font-size="58" fill="${RUST}">॥ वंशावली ॥</text>
    ${photo({ who: "dada", x: 176, y: 336, s: 0.9, r: -2.5, label: "दादा" })}
    ${photo({ who: "dadi", x: 406, y: 322, s: 0.9, r: 1.5, label: "दादी" })}
    ${photo({ who: "nana", x: 674, y: 322, s: 0.9, r: -1.5, label: "नाना" })}
    ${photo({ x: 904, y: 336, s: 0.9, r: 2.5, label: "नानी" })}
    ${photo({ who: "pita", x: 292, y: 700, s: 1, r: 1.5, label: "पिता" })}
    ${photo({ who: "maa", x: 788, y: 700, s: 1, r: -1.5, label: "माँ" })}
    ${photo({ who: "main", x: 540, y: 986, s: 1.06, r: -1, label: "मैं" })}</g>`,
    70,
  );
}

/**
 * Phones and tablets: the album seen close up, as a wide band above the words. It fades into the
 * page colour at the foot (a CSS mask does that), so nothing is ever drawn behind the text.
 */
function band() {
  const W = 1200;
  const H = 640;
  const r = rng(5);
  const L = [
    limb([[600, 700], [592, 560], [560, 520], [420, 520]], 30, 10, r, 7, 0.2, 1.35),
    limb([[600, 700], [608, 560], [640, 520], [780, 520]], 30, 10, r, 7, 0.2, 1.35),
    limb([[600, 720], [592, 520], [612, 300], [600, 20]], 40, 6, r, 11, 0.2, 1.4),
    limb([[420, 520], [300, 540], [180, 470], [60, 520]], 12, 4, r, 7, 0.1, 1.2),
    limb([[780, 520], [900, 540], [1020, 470], [1140, 520]], 12, 4, r, 7, 0.1, 1.2),
  ];
  return svg(
    W,
    H,
    `<g filter="url(#paper)"><rect width="${W}" height="${H}" fill="url(#page)"/></g>
    <g filter="url(#wobble)">${L.map((b) => b.wood).join("")}${L.map((b) => b.leaves).join("")}</g>
    ${photo({ who: "dada", x: 170, y: 252, s: 1.36, r: -3, label: "दादा" })}
    ${photo({ who: "dadi", x: 448, y: 236, s: 1.36, r: 1.5, label: "दादी" })}
    ${photo({ who: "pita", x: 752, y: 250, s: 1.36, r: -1.5, label: "पिता" })}
    ${photo({ who: "maa", x: 1030, y: 238, s: 1.36, r: 2.5, label: "माँ" })}`,
  );
}

/* ------------------------------------------------------------------ the three ritual plates (/guides) */
const PLATE = { w: 960, h: 720 };
const plate = (drawing) =>
  svg(PLATE.w, PLATE.h, `<g filter="url(#paper)"><rect width="${PLATE.w}" height="${PLATE.h}" fill="url(#page)"/></g>${border(PLATE.w, PLATE.h, 26)}<g filter="url(#wobble)">${drawing}</g>`);
const WASHES = `<linearGradient id="paan" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9aa860"/><stop offset=".5" stop-color="#6f8445"/><stop offset="1" stop-color="#4f6535"/></linearGradient>
<radialGradient id="nut" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#d9b487"/><stop offset=".6" stop-color="#a87443"/><stop offset="1" stop-color="#6d4424"/></radialGradient>
<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd08a"/><stop offset=".5" stop-color="#c9a24c"/><stop offset="1" stop-color="#93702a"/></linearGradient>`;

/** A betel leaf from its stalk at 0,0, pointing down: heart-shaped, with veins that curve to the tip. */
function betel(x, y, a, s) {
  const veins = [40, 92, 150]
    .flatMap((k, i) => [-1, 1].map((d) => `<path d="M0 ${6 + i * 34} C${d * k * 0.9} ${-10 + i * 40} ${d * (178 - i * 26)} ${70 + i * 52} ${d * (92 - i * 22)} ${232 + i * 30}"/>`))
    .join("");
  const fine = Array.from({ length: 9 }, (_, i) => [-1, 1].map((d) => `<path d="M0 ${60 + i * 31} C${d * 24} ${62 + i * 31} ${d * 44} ${74 + i * 29} ${d * (62 - i * 4)} ${92 + i * 28}"/>`).join("")).join("");
  return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M0 4 C-4 -40 -22 -74 -14 -118" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M0 4 C-4 -40 -22 -74 -14 -118" fill="none" stroke="#8c9a55" stroke-width="6" stroke-linecap="round"/>
  <path d="M0 0 C-26 -56 -176 -58 -196 74 C-212 196 -78 268 0 392 C78 268 212 196 196 74 C176 -58 26 -56 0 0 Z" fill="url(#paan)" stroke="${INK}" stroke-width="4"/>
  <path d="M-160 60 C-150 -10 -70 -26 -30 10 C-80 10 -130 40 -140 110 Z" fill="#d7dfa5" opacity=".28"/>
  <g fill="none" stroke="#e0e3b4" stroke-width="3.4" stroke-opacity=".8"><path d="M0 0 C6 120 -4 260 0 384"/>${veins}</g><g fill="none" stroke="#2f3d1c" stroke-width="1.3" stroke-opacity=".5">${fine}</g></g>`;
}

/** A marigold seen from the front: rings of notched petals, darker towards the heart. */
function marigold(x, y, s, seed) {
  const r = rng(seed);
  const rings = [
    [64, 19, "#e58a1e"],
    [51, 17, "#ee9d28"],
    [38, 14, "#f0ab35"],
    [25, 11, "#e58f1c"],
    [13, 7, "#c96a14"],
  ];
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${s})" stroke="#7a3a10" stroke-width="1.7" stroke-linejoin="round">${rings
    .map(([rad, count, fill]) =>
      Array.from({ length: count }, (_, i) => {
        const a = (360 * i) / count + r() * 14;
        const l = rad * (0.95 + r() * 0.14);
        return `<path d="M0 0 C-15 ${n(-l * 0.4)} -14 ${n(-l * 0.96)} -5 ${n(-l)} L0 ${n(-l * 0.9)} L6 ${n(-l * 1.01)} C14 ${n(-l * 0.94)} 14 ${n(-l * 0.4)} 0 0 Z" fill="${fill}" transform="rotate(${n(a)})"/>`;
      }).join(""),
    )
    .join("")}</g>`;
}

/** A doorway garland: marigolds on a sagging thread, mango leaves hanging between them. */
function garland() {
  const at = (t) => [96 + 768 * t, 124 + 220 * 4 * t * (1 - t)];
  const thread = `<path d="M96 124 C352 417 608 417 864 124" fill="none" stroke="${INK}" stroke-width="4"/>`;
  const mango = (x, y, a) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)})"><path d="M0 0 C-26 44 -24 120 0 176 C24 120 26 44 0 0 Z" fill="url(#paan)" stroke="${INK}" stroke-width="2.6"/><path d="M0 6 V164 M0 40 L-14 58 M0 40 L14 58 M0 74 L-17 94 M0 74 L17 94 M0 108 L-13 126 M0 108 L13 126" fill="none" stroke="#e0e3b4" stroke-width="1.6" stroke-opacity=".8"/></g>`;
  const N = 9;
  let leaves = "";
  let flowers = "";
  for (let i = 0; i < N; i++) {
    const [x, y] = at(i / (N - 1));
    flowers += marigold(x, y, i % 2 ? 0.86 : 1.06, 31 + i * 7);
    if (i < N - 1) {
      const [lx, ly] = at((i + 0.5) / (N - 1));
      leaves += mango(lx, ly + 6, (0.5 - (i + 0.5) / (N - 1)) * 16);
    }
  }
  const r = rng(77);
  const loose = Array.from({ length: 13 }, () => `<path d="M0 0 C-13 -14 -12 -38 -4 -42 L0 -37 L5 -42 C12 -38 13 -14 0 0 Z" fill="${r() > 0.5 ? "#e58a1e" : "#f0ab35"}" stroke="#7a3a10" stroke-width="1.7" transform="translate(${n(200 + r() * 560)} ${n(612 + r() * 40)}) rotate(${n(r() * 360)}) scale(${n(0.8 + r() * 0.4)})"/>`).join("");
  return thread + leaves + flowers + loose;
}

/** Whole supari on a brass thali, with a paan leaf laid behind them. */
function supari() {
  const nut = (x, y, s, a) => {
    const r = rng(Math.round(x));
    const streaks = Array.from({ length: 15 }, (_, i) => {
      const k = -76 + i * 11;
      return `<path d="M${n(k * 0.22)} -76 C${n(k * 0.9)} -40 ${n(k * 1.06)} 20 ${n(k * 0.72)} ${n(60 + r() * 14)}"/>`;
    }).join("");
    return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><ellipse cx="8" cy="84" rx="82" ry="14" fill="#3a2110" opacity=".35"/><path d="M0 -84 C56 -82 90 -34 86 18 C82 64 44 84 0 84 C-44 84 -82 64 -86 18 C-90 -34 -56 -82 0 -84 Z" fill="url(#nut)" stroke="${INK}" stroke-width="4"/><g fill="none" stroke="#5a3518" stroke-width="2" stroke-opacity=".55">${streaks}</g><path d="M-22 -76 C-10 -92 12 -92 24 -76 C12 -64 -10 -64 -22 -76 Z" fill="#e9cfa4" stroke="${INK}" stroke-width="2.6"/><path d="M-58 -24 C-50 -48 -36 -58 -24 -62" fill="none" stroke="#fff0d2" stroke-width="7" stroke-linecap="round" opacity=".55"/></g>`;
  };
  return `${betel(384, 392, 118, 0.76)}${betel(576, 392, -118, 0.76)}
  <ellipse cx="480" cy="520" rx="330" ry="96" fill="#3a2110" opacity=".25" transform="translate(6 18)"/>
  <ellipse cx="480" cy="510" rx="330" ry="96" fill="url(#brass)" stroke="${INK}" stroke-width="4"/><ellipse cx="480" cy="502" rx="284" ry="74" fill="#b98f3d" stroke="${INK}" stroke-width="2.4"/><ellipse cx="480" cy="506" rx="270" ry="66" fill="url(#brass)"/>
  ${nut(364, 430, 1, -9)}${nut(604, 424, 1.04, 8)}${nut(484, 470, 1.12, -2)}`;
}

/* ------------------------------------------------------------------ the WhatsApp link preview */
function preview() {
  return `<div style="position:relative;width:1200px;height:630px;overflow:hidden;background:radial-gradient(circle at 78% 45%,#5a4432 0,#2b231c 62%)">
    <div style="position:absolute;left:624px;top:-40px;transform:scale(.52);transform-origin:0 0">${album()}</div>
    <div style="position:absolute;left:72px;top:122px;width:560px;color:#f7f0e4">
      <p style="font:700 86px/1.05 'Art Serif'">Vanshavali</p>
      <p style="font:600 62px/1.5 'Art Deva';color:#e3c06a">वंशावली</p>
      <p style="font:400 32px/1.45 'Art Sans';margin-top:26px">Your family tree, photos and stories. Private by default.</p>
      <p style="font:500 30px/1.6 'Art Sans Deva';margin-top:14px">अपने परिवार की पीढ़ियाँ सहेजें</p>
    </div></div>`;
}

const html = (body, w, h, bg = "transparent") => `<!doctype html><style>${FONTS} *{margin:0} body{width:${w}px;height:${h}px;overflow:hidden;background:${bg}} svg{display:block}</style>${body}`;

const JOBS = {
  "landing/album.webp": () => ({ w: 1220, h: 1340, body: album(), q: 0.84 }),
  "landing/album-phone.webp": () => ({ w: 1200, h: 640, body: band(), q: 0.78, scale: 0.75, bg: "#efdcb9" }),
  "landing/plate-paan.webp": () => ({ ...PLATE, body: plate(betel(372, 226, 24, 0.98) + betel(610, 196, -20, 1.06)), q: 0.8, bg: "#efdcb9" }),
  "landing/plate-marigold.webp": () => ({ ...PLATE, body: plate(garland()), q: 0.8, bg: "#efdcb9" }),
  "landing/plate-supari.webp": () => ({ ...PLATE, body: plate(supari()), q: 0.8, bg: "#efdcb9" }),
  "share/preview.jpg": () => ({ w: 1200, h: 630, body: preview(), q: 0.86, bg: "#2b231c" }),
};

const only = process.env.ONLY;
const browser = await chromium.launch({ executablePath: process.env.VSH_E2E_CHROMIUM_PATH });
const page = await browser.newPage();
for (const [name, make] of Object.entries(JOBS)) {
  if (only && !name.includes(only)) continue;
  const { w, h, body, q, bg, scale = 1 } = make();
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(html(body, w, h, bg));
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: !bg });
  // Chromium's own encoder, so no image library is needed.
  const data = await page.evaluate(
    async ([src, type, quality, k]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL(type, quality);
    },
    [`data:image/png;base64,${png.toString("base64")}`, name.endsWith(".jpg") ? "image/jpeg" : "image/webp", q, scale],
  );
  const file = join(out, name);
  mkdirSync(dirname(file), { recursive: true });
  const bytes = Buffer.from(data.split(",")[1], "base64");
  writeFileSync(file, bytes);
  console.log(name, `${Math.round(w * scale)}×${Math.round(h * scale)}`, `${Math.round(bytes.length / 1024)} KB`);
}
await browser.close();
