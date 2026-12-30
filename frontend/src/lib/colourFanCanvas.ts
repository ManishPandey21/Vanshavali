import "@fontsource/bodoni-moda/latin-400.css";
import "@fontsource/libre-baskerville/latin-400.css";
import "@fontsource/libre-baskerville/latin-400-italic.css";
import type { PosterCard } from "./cards";
import type { Ctx } from "./canvasText";
import { FAN_FACES, FAN_PAPER, fanPoster, fanSheet, type FanKind, type Measure } from "./colourFan";
import { frameWidth, pictureFrame } from "./posterArt";

/** Loads the fans' own faces for these letters; measuring or drawing before that would use a stand-in. */
export const fanFaces = (letters: string) =>
  Promise.all([`400 40px ${FAN_FACES.title}`, `400 40px ${FAN_FACES.serif}`, `italic 400 40px ${FAN_FACES.serif}`, `400 40px ${FAN_FACES.sans}`].map((f) => document.fonts.load(f, letters).catch(() => [])));

let ruler: Ctx | null = null;
export const measureText: Measure = (text, face, italic) => {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return text.length * 50;
  ruler.font = `${italic ? "italic " : ""}400 100px ${FAN_FACES[face]}`;
  return ruler.measureText(text).width;
};

/** One of the colour fans as a poster, with its picture frame on top. */
export async function drawColourFan(c: Ctx, d: PosterCard & { design: FanKind }, w: number, h: number) {
  await fanFaces(JSON.stringify(d));
  c.fillStyle = FAN_PAPER;
  c.fillRect(0, 0, w, h);
  const f = frameWidth(d.frame ?? "none", w, h);
  const sheet = fanSheet(d.design);
  const k = Math.min((w - f * 2) / sheet.w, (h - f * 2) / sheet.h);
  c.save();
  c.translate((w - sheet.w * k) / 2, (h - sheet.h * k) / 2);
  c.scale(k, k);
  const words = { title: d.title, brand: d.fan?.brand ?? "", subtitle: d.subtitle, lines: d.fan?.lines ?? [] };
  for (const s of fanPoster(d.design, d.slots, d.fan?.rings ?? 4, words, measureText)) {
    if (s.kind === "path") {
      const path = new Path2D(s.d);
      if (s.fill) {
        c.fillStyle = s.fill;
        c.fill(path);
      }
      if (s.stroke) {
        c.strokeStyle = s.stroke;
        c.lineWidth = s.width ?? 1;
        c.stroke(path);
      }
      continue;
    }
    c.save();
    c.translate(s.x, s.y);
    c.rotate((s.turn * Math.PI) / 180);
    c.font = `${s.italic ? "italic " : ""}400 ${s.size}px ${FAN_FACES[s.face]}`;
    if (s.spaced) c.letterSpacing = `${s.size * 0.22 * k}px`;
    c.fillStyle = s.fill;
    c.textAlign = "center";
    c.fillText(s.text, 0, 0);
    c.restore();
  }
  c.restore();
  pictureFrame(c, w, h, d.frame ?? "none");
}
