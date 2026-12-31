// The render command of the Python worker (ADR-0051).
//
//   node scripts/render.mjs --payload payload.json --out-dir DIR --output poster|mp4
//                           [--supervised] [--scale 1.5] [--frames 0-89] [--poster-frame N]
//
// --supervised: the worker holds this process's standard input open. When it closes, the worker is
// gone, so everything is ended here (ADR-0051 §5). SIGTERM stops the render in an orderly way.
// The other options are for measuring and looking (scripts/bench.mjs); the product renders 1280×720.
//
// payload.json = { "composition": "FanChart", "props": RenderProps }. Writes poster.png (always)
// and video.mp4 (output=mp4) into DIR, prints JSON progress lines ({"progress": 0..1}) and finally
// one {"result": {...}} line. Exit code != 0 on failure; the last stderr line is a short error code.
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { BUNDLE_DIR, browserExecutable } from "./common.mjs";
import { writeMusic } from "./music.mjs";
import { writePage } from "./page.mjs";
import { picturesAreEmbedded } from "./payload.mjs";
import { descendants, killAll } from "./procs.mjs";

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
const frames = arg("frames")?.split("-").map(Number);
const output = arg("output") ?? "mp4";
if (!payloadPath || !outDir) fail("usage");
if (!existsSync(path.join(BUNDLE_DIR, "page.js"))) fail("bundle_missing");
const payload = JSON.parse(readFileSync(payloadPath, "utf8"));
if (!ALLOWED.has(payload.composition)) fail("unknown_composition");
if (!picturesAreEmbedded(payload.props)) fail("external_picture");

const stop = new AbortController();
function stopNow(code) {
  killAll(descendants());
  process.exit(code);
}
process.on("SIGTERM", () => {
  if (stop.signal.aborted) return;
  stop.abort();
  setTimeout(() => stopNow(4), 3000);
});
if (process.argv.includes("--supervised")) {
  process.stdin.on("end", () => stopNow(3)).on("error", () => stopNow(3)).resume();
}

// Settings of HyperFrames, before it is loaded. The page may reach its own server only, nothing is
// kept between renders, and messages do not name files.
const browser = browserExecutable();
Object.assign(process.env, {
  PRODUCER_RESTRICT_PAGE_NETWORK: "true",
  PRODUCER_FILE_NAMES_IN_ERRORS: "false",
  HYPERFRAMES_EXTRACT_CACHE_DIR: "off",
  HYPERFRAMES_NO_TELEMETRY: "1", // only its command line reports usage, and that is not installed here
  ...(browser ? { PRODUCER_HEADLESS_SHELL_PATH: browser } : {}),
});
const { createRenderJob, executeRenderJob } = await import("@hyperframes/producer");
const { describe, FPS, WIDTH, HEIGHT } = await import(pathToFileURL(path.join(BUNDLE_DIR, "plan.mjs")));

const say = (progress) => console.log(JSON.stringify({ progress }));
const quiet = { error() {}, warn() {}, info() {}, debug() {} };
const page = path.join(outDir, "page");
/** Film the frames from `first` up to and including `last`. */
async function film(target, format, first, last, onProgress = () => {}) {
  const job = createRenderJob({
    fps: { num: FPS, den: 1 },
    quality: "standard",
    format,
    range: { startSeconds: first / FPS, endSeconds: (last + 1) / FPS },
    workers: Number(process.env.RENDER_WORKERS ?? 1),
    hdrMode: "force-sdr",
    strictness: "strict", // a missing letter or picture is a failure, not a flawed film
    expectedOutputDimensions: { width: WIDTH * scale, height: HEIGHT * scale },
    logger: quiet,
  });
  await executeRenderJob(job, page, target, (j) => onProgress(j.progress / 100), stop.signal);
}

/** Joins the film's own music to the finished picture (ADR-0055 §4). The picture is not encoded again. */
async function addMusic(video, plan, first, last) {
  if (payload.props.music.piece !== "bhupali") throw new Error("unknown music");
  const sound = path.join(outDir, "music.wav"), joined = path.join(outDir, "joined.mp4");
  writeMusic(sound, plan);
  const part = ["-ss", String(first / FPS), "-t", String((last - first + 1) / FPS)];
  await promisify(execFile)("ffmpeg", ["-v", "error", "-y", "-i", video, ...part, "-i", sound, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", joined], { signal: stop.signal });
  renameSync(joined, video);
  rmSync(sound);
}

let exitCode = 0;
try {
  const plan = { ...describe(payload.props), fps: FPS, width: WIDTH, height: HEIGHT };
  writePage(page, payload, plan, scale);
  const poster = path.join(outDir, "poster.png");
  const still = path.join(outDir, "still");
  const at = Math.min(plan.frames - 1, Number(arg("poster-frame") ?? plan.posterFrame));
  await film(still, "png-sequence", at, at);
  renameSync(path.join(still, readdirSync(still).find((f) => f.endsWith(".png"))), poster);
  rmSync(still, { recursive: true, force: true });
  say(output === "mp4" ? 0.05 : 1);
  let video = null;
  const [first, last] = frames ?? [0, plan.frames - 1];
  if (output === "mp4") {
    video = path.join(outDir, "video.mp4");
    let told = 0;
    await film(video, "mp4", first, last, (p) => {
      if (p - told < 0.05) return;
      told = p;
      say(0.05 + p * 0.95);
    });
    if (payload.props.music) await addMusic(video, plan, first, last);
  }
  console.log(
    JSON.stringify({
      result: { poster, video, width: WIDTH * scale, height: HEIGHT * scale, fps: FPS, durationInFrames: plan.frames, renderedFrames: last - first + 1, notes: plan.notes },
    }),
  );
} catch (err) {
  console.error(err?.stack ?? String(err));
  console.error(stop.signal.aborted ? "stopped" : "render_failed");
  exitCode = 1;
}
rmSync(page, { recursive: true, force: true });
// Never leave a browser behind, and never wait on one (ADR-0017).
killAll(descendants());
process.exit(exitCode);
