// A real render that is stopped leaves no process behind, however it is stopped (ADR-0051 §5).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { BUNDLE_DIR, ROOT } from "./common.mjs";
import { syntheticFamily } from "./families.mjs";
import { descendants } from "./procs.mjs";

if (!existsSync(BUNDLE_DIR)) await import("./build.mjs");
const dir = mkdtempSync(path.join(os.tmpdir(), "vsh-stop-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const file = path.join(dir, "payload.json");
/** Ended processes stay listed as "Z" until init has collected them; they use nothing any more. */
const alive = (pid) => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat.slice(stat.lastIndexOf(")") + 2)[0] !== "Z";
  } catch {
    return false;
  }
};
const running = (pid) => descendants(pid).concat(pid).filter(alive);

function start(payload, ...args) {
  writeFileSync(file, JSON.stringify(payload));
  const child = spawn(process.execPath, [path.join(ROOT, "scripts", "render.mjs"), "--payload", file, "--out-dir", dir, "--output", "mp4", ...args], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "", err = "";
  child.stderr.on("data", (d) => (err += d));
  const exit = new Promise((r) => child.on("exit", (code) => r({ code, out, err })));
  const busy = new Promise((r) => child.stdout.on("data", (d) => { out += d; if (/"progress":0\.[3-9]/.test(out)) r(true); })); // the film itself is under way
  return { child, exit, busy };
}
const within = (promise, ms) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error("too slow")), ms).unref())]);

for (const [name, stop] of [["asked to stop", (c) => c.kill("SIGTERM")], ["left by its worker", (c) => c.stdin.destroy()]]) {
  test(`a render that is ${name} ends with its browser`, { skip: !existsSync("/proc/self/stat") && "needs /proc", timeout: 90_000 }, async () => {
    const { child, exit, busy } = start(syntheticFamily(60), "--supervised");
    await Promise.race([within(busy, 70_000), exit.then((r) => assert.fail(r.err))]);
    const all = running(child.pid);
    assert.ok(all.length > 2, "a browser is running");
    stop(child);
    const { code } = await within(exit, 10_000);
    assert.notEqual(code, 0);
    for (let i = 0; i < 20 && all.some(alive); i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(all.filter(alive), []);
  });
}

test("a picture from elsewhere is refused before any browser starts", async () => {
  const payload = syntheticFamily(2);
  payload.props.data.nodes[0].photo = { src: "https://example.org/a.jpg" };
  const { code, err } = await start(payload).exit;
  assert.notEqual(code, 0);
  assert.match(err.trim().split("\n").at(-1), /external_picture/);
});

test("a family's own words are never read as markup or fetched as an address", { timeout: 60_000 }, async () => {
  let asked = 0;
  const server = createServer((_, res) => { asked++; res.end("x"); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const payload = syntheticFamily(2);
  payload.props.data.nodes[0].person.name = `</script><script src="${url}/a.js"></script>`;
  payload.props.data.nodes[1].person.name = `<img src="${url}/b.png">`;
  payload.props.branding.title = `url(${url}/c.png) <link rel=stylesheet href="${url}/d.css">`;
  writeFileSync(file, JSON.stringify(payload));
  const child = spawn(process.execPath, [path.join(ROOT, "scripts", "render.mjs"), "--payload", file, "--out-dir", dir, "--output", "poster"], { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  assert.equal(await new Promise((r) => child.on("exit", r)), 0, err);
  server.close();
  assert.equal(asked, 0);
  assert.ok(!existsSync(path.join(dir, "page")), "the page with the family's data is removed");
});
