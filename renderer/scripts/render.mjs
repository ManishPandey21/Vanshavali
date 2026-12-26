// Render CLI used by the Python render worker (ADR-0017).
//
//   node scripts/render.mjs --payload payload.json --out-dir DIR --output poster|mp4
//                           [--supervised] [--scale 1.5] [--frames 0-89]
//
// --supervised: the worker holds this process's standard input open. When it closes, the worker is
// gone, so everything is ended here (ADR-0051 §5). SIGTERM stops the render in an orderly way.
// --scale and --frames are for measuring (scripts/bench.mjs); the product renders at 1280×720.
//
// payload.json = { "composition": "FanChart", "props": RenderProps }. Writes poster.png (always)
// and video.mp4 (output=mp4) into DIR, prints JSON progress lines ({"progress": 0..1}) and finally
// one {"result": {...}} line. Exit code != 0 on failure; the last stderr line is a short error code.
import { makeCancelSignal, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { openRenderBrowser } from "./browser.mjs";
import { descendants, killAll } from "./procs.mjs";
import { picturesAreEmbedded } from "./payload.mjs";
import { BUNDLE_DIR, CHROMIUM_OPTIONS, browserExecutable } from "./common.mjs";

const ALLOWED = new Set(["FanChart", "PedigreeChart", "FamilyTree", "LifespanTimeline", "EventTimeline"]);

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function fail(code) {
  console.error(code);
  process.exit(2);
}

const payloadPath = arg("payload");
const outDir = arg("out-dir");
const scale = Number(arg("scale") ?? 1);
const frameRange = arg("frames")?.split("-").map(Number);
const output = arg("output") ?? "mp4";
if (!payloadPath || !outDir) fail("usage");
if (!existsSync(path.join(BUNDLE_DIR, "index.html"))) fail("bundle_missing");
const payload = JSON.parse(readFileSync(payloadPath, "utf8"));
if (!ALLOWED.has(payload.composition)) fail("unknown_composition");
if (!picturesAreEmbedded(payload.props)) fail("external_picture");

const { cancelSignal, cancel } = makeCancelSignal();
function stopNow(code) {
  killAll(descendants());
  process.exit(code);
}
let stopping = false;
process.on("SIGTERM", () => {
  if (stopping) return;
  stopping = true;
  cancel();
  setTimeout(() => stopNow(4), 3000);
});
if (process.argv.includes("--supervised")) {
  process.stdin.on("end", () => stopNow(3)).on("error", () => stopNow(3)).resume();
}

const browserPath = browserExecutable();
// first stderr line only (the API reads the last line as an error code): which browser this run uses
process.stderr.write(`browser=${browserPath ?? "remotion-headless-shell"}\n`);
let exitCode = 0;
try {
  // one browser for every step (selectComposition, renderStill, renderMedia), opened with a retry
  const browser = await openRenderBrowser();
  const common = {
    serveUrl: BUNDLE_DIR,
    inputProps: payload.props,
    browserExecutable: browserPath,
    chromiumOptions: CHROMIUM_OPTIONS,
    puppeteerInstance: browser,
    logLevel: "error",
  };
  let composition;
  let poster;
  let video = null;
  try {
    composition = await selectComposition({ ...common, id: payload.composition });
    // a family tree says itself which frame shows it best (src/family.ts)
    const { posterFrame: chosen } = composition.props.summary ?? {};
    const posterFrame = Math.min(composition.durationInFrames - 1, chosen ?? Math.round(composition.durationInFrames * 0.72));
    poster = path.join(outDir, "poster.png");
    await renderStill({ ...common, composition, output: poster, frame: posterFrame, imageFormat: "png", scale, cancelSignal });
    console.log(JSON.stringify({ progress: output === "mp4" ? 0.05 : 1 }));
    if (output === "mp4") {
      video = path.join(outDir, "video.mp4");
      let last = 0;
      await renderMedia({
        ...common,
        composition,
        codec: "h264",
        outputLocation: video,
        scale,
        frameRange: frameRange ?? null,
        cancelSignal,
        concurrency: Number(process.env.REMOTION_CONCURRENCY ?? 2),
        onProgress: ({ progress }) => {
          if (progress - last >= 0.05 || progress === 1) {
            last = progress;
            console.log(JSON.stringify({ progress: 0.05 + progress * 0.95 }));
          }
        },
      });
    }
  } finally {
    await browser.close({ silent: true });
  }
  console.log(
    JSON.stringify({
      result: {
        poster,
        video,
        width: composition.width * scale,
        height: composition.height * scale,
        fps: composition.fps,
        durationInFrames: composition.durationInFrames,
        renderedFrames: frameRange ? frameRange[1] - frameRange[0] + 1 : composition.durationInFrames,
        notes: composition.props.summary?.notes ?? {},
      },
    }),
  );
} catch (err) {
  console.error(stopping ? "stopped" : err?.stack ?? String(err));
  exitCode = 1;
}
// Never leave a Chrome behind, and never wait on one: whatever is still running belongs to this
// render (e.g. an abandoned launch), so kill it and exit explicitly (ADR-0017).
killAll(descendants());
process.exit(exitCode);
