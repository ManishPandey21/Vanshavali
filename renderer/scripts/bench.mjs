// Measure renders of synthetic families (ADR-0051): wall time, CPU time, peak memory, file size.
//
//   node scripts/bench.mjs --people 15,60 --scale 1,1.5 [--concurrency 2] [--output mp4] [--frames 0-299]
//
// Memory is the proportional set size (PSS) of node, Chromium and FFmpeg together, sampled every
// 250 ms, so shared pages are counted once. One render at a time, as on a render worker.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { syntheticFamily } from "./families.mjs";
import { ROOT } from "./common.mjs";
import { descendants } from "./procs.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const list = (name, fallback) => arg(name, fallback).split(",");
const ticks = 100; // USER_HZ on Linux

function sample(pid) {
  let pss = 0, cpu = 0;
  for (const p of [pid, ...descendants(pid)]) {
    try {
      pss += Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${p}/smaps_rollup`, "utf8"))?.[1] ?? 0);
      const stat = readFileSync(`/proc/${p}/stat`, "utf8");
      const f = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      cpu += Number(f[11]) + Number(f[12]) + Number(f[13]) + Number(f[14]);
    } catch {
      // the process ended while we were reading
    }
  }
  return { mb: pss / 1024, cpu: cpu / ticks };
}

const rows = [];
for (const people of list("people", "15,60").map(Number)) {
  for (const scale of list("scale", "1")) {
    for (const concurrency of list("concurrency", "2")) {
      const dir = mkdtempSync(path.join(os.tmpdir(), "vsh-bench-"));
      const payload = path.join(dir, "payload.json");
      writeFileSync(payload, JSON.stringify(syntheticFamily(people, { locale: arg("locale", "en") })));
      const start = performance.now();
      const args = [path.join(ROOT, "scripts", "render.mjs"), "--payload", payload, "--out-dir", dir, "--output", arg("output", "mp4"), "--scale", scale];
      if (arg("frames")) args.push("--frames", arg("frames"));
      const child = spawn(process.execPath, args, { env: { ...process.env, REMOTION_CONCURRENCY: concurrency }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "", peak = 0, cpu = 0;
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      const timer = setInterval(() => {
        const s = sample(child.pid);
        peak = Math.max(peak, s.mb);
        cpu = Math.max(cpu, s.cpu);
      }, 250);
      const code = await new Promise((done) => child.on("close", done));
      clearInterval(timer);
      const seconds = (performance.now() - start) / 1000;
      if (code !== 0) {
        rows.push({ people, scale, concurrency, failed: err.trim().split("\n").at(-1) });
      } else {
        const r = JSON.parse(out.trim().split("\n").at(-1)).result;
        const frames = r.renderedFrames ?? r.durationInFrames;
        rows.push({
          people, scale: Number(scale), concurrency: Number(concurrency),
          film_s: Math.round((r.durationInFrames / r.fps) * 10) / 10, frames,
          wall_s: Math.round(seconds * 10) / 10, ms_per_frame: Math.round((seconds * 1000) / frames),
          cpu_s: Math.round(cpu), peak_mb: Math.round(peak), mp4_mb: r.video ? Math.round((statSync(r.video).size / 1e6) * 100) / 100 : null,
        });
      }
      console.log(JSON.stringify(rows.at(-1)));
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
if (arg("json")) writeFileSync(arg("json"), JSON.stringify({ cpus: os.cpus().length, model: os.cpus()[0].model, memory_gb: Math.round(os.totalmem() / 2 ** 30), rows }, null, 1));
