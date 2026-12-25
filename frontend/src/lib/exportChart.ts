import { saveBlob } from "../api/client";

/**
 * Sent to a chart's SVG before (`detail: true`) and after (`false`) it is copied into a file. A
 * chart that shows only a part of itself on screen (pan, zoom) draws all of it in between.
 */
export const EXPORT_EVENT = "vsh:export";
/** The largest picture every browser can draw (iOS Safari: 16.7 million pixels). */
const MAX_SIDE = 16384;
const MAX_AREA = 16_777_216;

/** Serialise an on-screen chart SVG into a standalone file (fonts fall back to the system). */
export function svgMarkup(svg: SVGSVGElement): string {
  return exportCopy(svg).markup;
}

function exportCopy(svg: SVGSVGElement): { markup: string; width: number; height: number } {
  svg.dispatchEvent(new CustomEvent(EXPORT_EVENT, { detail: true }));
  try {
    return copy(svg);
  } finally {
    svg.dispatchEvent(new CustomEvent(EXPORT_EVENT, { detail: false }));
  }
}

function copy(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const box = svg.viewBox.baseVal;
  if (box && box.width) {
    clone.setAttribute("width", String(box.width));
    clone.setAttribute("height", String(box.height));
  }
  // interactive-only attributes have no meaning in a file
  clone.querySelectorAll("[tabindex]").forEach((el) => el.removeAttribute("tabindex"));
  // credits that the page shows beside the drawing travel inside the file
  clone.querySelectorAll("[data-export-only]").forEach((el) => el.removeAttribute("display"));
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = "text{font-family:'Noto Sans','Noto Sans Devanagari',Arial,sans-serif}";
  clone.insertBefore(style, clone.firstChild);
  return { markup: new XMLSerializer().serializeToString(clone), width: box?.width || svg.clientWidth || 800, height: box?.height || svg.clientHeight || 600 };
}

/** Photos are temporary addresses inside this page; a file needs the pictures themselves. */
async function withImages(markup: string): Promise<string> {
  const urls = [...new Set([...markup.matchAll(/href="(blob:[^"]+)"/g)].map((m) => m[1]))];
  for (const url of urls) {
    try {
      const blob = await (await fetch(url)).blob();
      const data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error("read"));
        r.readAsDataURL(blob);
      });
      markup = markup.replaceAll(url, data);
    } catch {
      /* a photo that cannot be read leaves its place empty */
    }
  }
  return markup;
}

export async function downloadSvg(svg: SVGSVGElement, filename: string) {
  saveBlob(new Blob([await withImages(svgMarkup(svg))], { type: "image/svg+xml" }), `${filename}.svg`);
}

export async function downloadPng(svg: SVGSVGElement, filename: string, scale = 2) {
  const drawn = exportCopy(svg);
  const markup = await withImages(drawn.markup);
  const k = Math.min(scale, MAX_SIDE / drawn.width, MAX_SIDE / drawn.height, Math.sqrt(MAX_AREA / (drawn.width * drawn.height)));
  const width = Math.floor(drawn.width * k);
  const height = Math.floor(drawn.height * k);
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("render"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (blob) saveBlob(blob, `${filename}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Clean print/PDF: the page's print stylesheet hides navigation and controls (.no-print). */
export function printChart() {
  window.print();
}
