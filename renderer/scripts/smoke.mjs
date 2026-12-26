// Real render test: render every composition's poster and two MP4s, check the outputs.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT } from "./common.mjs";

const node = process.execPath;
/** What FFmpeg finds in a film. A missing ffprobe fails the test: the check is never skipped. */
function probe(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_name,pix_fmt,nb_read_frames:format=duration", "-of", "json", file], { encoding: "utf8" });
  const { streams, format } = JSON.parse(out);
  return { codec: streams[0].codec_name, pixels: streams[0].pix_fmt, frames: Number(streams[0].nb_read_frames), seconds: Number(format.duration) };
}
const fixtures = JSON.parse(readFileSync(path.join(ROOT, "fixtures", "samples.json"), "utf8"));
const work = mkdtempSync(path.join(os.tmpdir(), "vsh-render-"));
for (const [composition, props] of Object.entries(fixtures)) {
  const dir = mkdtempSync(path.join(work, `${composition}-`));
  const payload = path.join(dir, "payload.json");
  writeFileSync(payload, JSON.stringify({ composition, props }));
  const output = composition === "FanChart" || composition === "EventTimeline" ? "mp4" : "poster";
  // a render that does not finish in 5 minutes is a failure, never a CI job hanging for hours
  const r = spawnSync(node, [path.join(ROOT, "scripts", "render.mjs"), "--payload", payload, "--out-dir", dir, "--output", output], {
    encoding: "utf8",
    timeout: 5 * 60_000,
    killSignal: "SIGKILL",
  });
  if (r.error) throw new Error(`${composition}: render did not finish (${r.error.message})`);
  if (r.status !== 0) {
    console.error(r.stderr);
    throw new Error(`${composition}: render failed`);
  }
  const result = JSON.parse(r.stdout.trim().split("\n").at(-1)).result;
  const png = readFileSync(result.poster);
  if (png.subarray(1, 4).toString() !== "PNG" || png.length < 2000) throw new Error(`${composition}: bad poster`);
  if (output === "mp4") {
    const size = statSync(result.video).size;
    const { codec, pixels, frames, seconds } = probe(result.video);
    if (size < 10_000) throw new Error(`${composition}: video too small`);
    if (codec !== "h264" || pixels !== "yuv420p") throw new Error(`${composition}: ${codec} ${pixels} does not play everywhere`);
    if (frames !== result.durationInFrames) throw new Error(`${composition}: ${frames} frames instead of ${result.durationInFrames}`);
    const expected = result.durationInFrames / result.fps;
    if (Math.abs(seconds - expected) > 0.1) throw new Error(`${composition}: duration ${seconds} != ${expected}`);
    console.log(`ok ${composition}: poster ${png.length} B, mp4 ${size} B, ${expected.toFixed(1)} s`);
  } else {
    console.log(`ok ${composition}: poster ${png.length} B`);
  }
}
