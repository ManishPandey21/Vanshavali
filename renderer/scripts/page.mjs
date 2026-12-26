// The folder HyperFrames films: one page with the payload inside.
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BUNDLE_DIR } from "./common.mjs";

/** `scale` 1.5 is 1080 lines, 3 is 2160: the page is drawn larger, not enlarged afterwards. */
export function writePage(dir, payload, plan, scale = 1) {
  mkdirSync(dir, { recursive: true });
  cpSync(BUNDLE_DIR, dir, { recursive: true, filter: (f) => !f.endsWith("plan.mjs") });
  const [w, h] = [plan.width * scale, plan.height * scale];
  // Base64: HyperFrames looks for addresses in a page's text and fetches them before filming. A
  // family's own words must never be read that way, nor as markup.
  const data = Buffer.from(JSON.stringify(payload)).toString("base64");
  writeFileSync(
    path.join(dir, "index.html"),
    `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=${w}, height=${h}">
<link rel="stylesheet" href="page.css">
<style>html,body{margin:0}*{box-sizing:border-box}#film{position:relative;width:${w}px;height:${h}px;overflow:hidden}#root{position:absolute;width:${plan.width}px;height:${plan.height}px;transform:scale(${scale});transform-origin:0 0}</style>
</head><body>
<div id="film" data-composition-id="film" data-start="0" data-duration="${plan.frames / plan.fps}" data-width="${w}" data-height="${h}" data-no-timeline><div id="root"></div></div>
<script id="payload" type="application/json">${data}</script>
<script src="page.js"></script>
</body></html>
`,
  );
  return dir;
}
