/**
 * Draws the three ritual plates on /guides and the WhatsApp link preview (words beside the owner's
 * Ganesha picture, public/landing/ganesh-wide.webp, which is not made here). Everything else is an
 * original drawing made of the SVG in this file: no photograph, no stock art, no other brand.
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
<linearGradient id="page" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f5e8cd"/><stop offset=".55" stop-color="#efdcb9"/><stop offset="1" stop-color="#dfc398"/></linearGradient>`;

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
  return `<div style="position:relative;width:1200px;height:630px;overflow:hidden;background:#2b231c">
    <img src="data:image/webp;base64,${readFileSync(join(here, "../public/landing/ganesh-wide.webp")).toString("base64")}" style="position:absolute;right:0;top:0;width:620px;height:630px;object-fit:cover;object-position:100% 50%;-webkit-mask-image:linear-gradient(to right,transparent,#000 22%)">
    <div style="position:absolute;left:72px;top:122px;width:500px;color:#f7f0e4">
      <p style="font:700 86px/1.05 'Art Serif'">Vanshavali</p>
      <p style="font:600 62px/1.5 'Art Deva';color:#e3c06a">वंशावली</p>
      <p style="font:400 32px/1.45 'Art Sans';margin-top:26px">Your family tree, photos and stories. Private by default.</p>
      <p style="font:500 30px/1.6 'Art Sans Deva';margin-top:14px">अपने परिवार की पीढ़ियाँ सहेजें</p>
    </div></div>`;
}

const html = (body, w, h, bg = "transparent") => `<!doctype html><style>${FONTS} *{margin:0} body{width:${w}px;height:${h}px;overflow:hidden;background:${bg}} svg{display:block}</style>${body}`;

const JOBS = {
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
