// Pictures of chosen frames, for looking at a film: node scripts/stills.mjs payload.json OUT 100,200 [scale]
import { renderStill, selectComposition } from "@remotion/renderer";
import { readFileSync } from "node:fs";
import path from "node:path";
import { openRenderBrowser } from "./browser.mjs";
import { BUNDLE_DIR, CHROMIUM_OPTIONS, browserExecutable } from "./common.mjs";

const [payloadPath, out, frames, scale = "1"] = process.argv.slice(2);
const payload = JSON.parse(readFileSync(payloadPath, "utf8"));
const browser = await openRenderBrowser();
const common = { serveUrl: BUNDLE_DIR, inputProps: payload.props, browserExecutable: browserExecutable(), chromiumOptions: CHROMIUM_OPTIONS, puppeteerInstance: browser, logLevel: "error" };
const composition = await selectComposition({ ...common, id: payload.composition });
console.log(JSON.stringify({ frames: composition.durationInFrames, summary: composition.props.summary }));
for (const f of frames.split(",").map(Number)) {
  await renderStill({ ...common, composition, frame: f < 0 ? composition.durationInFrames + f : f, output: path.join(out, `${path.basename(payloadPath, ".json")}-${f}.png`), scale: Number(scale) });
}
await browser.close({ silent: true });
process.exit(0);
