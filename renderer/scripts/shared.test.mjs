// The film is drawn by the app's own chart code (ADR-0051 §1): one import, no copies. What that code
// may bring along is limited here, so that the browser app does not leak into the renderer.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { APP_SRC, ROOT } from "./common.mjs";
import { picturesAreEmbedded } from "./payload.mjs";

const SHARED = ["components/tree/ConnectorLines.tsx", "lib/cardText.ts", "lib/familyEngine.ts", "lib/familyLines.ts", "lib/familyRoutes.ts", "lib/treeLayout.ts"];

/** Files and packages that are really loaded: `import type` disappears when the bundle is made. */
function imports(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  return source.statements
    .filter((s) => (ts.isImportDeclaration(s) && !s.importClause?.isTypeOnly) || (ts.isExportDeclaration(s) && s.moduleSpecifier && !s.isTypeOnly))
    .map((s) => s.moduleSpecifier.text);
}
const resolve = (base) => [base, `${base}.ts`, `${base}.tsx`].find((f) => /\.tsx?$/.test(f) && existsSync(f));

const files = new Set();
const packages = new Set();
const queue = ts.sys.readDirectory(path.join(ROOT, "src"), [".ts", ".tsx"]);
for (const file of queue) {
  for (const name of imports(file)) {
    const target = name.startsWith("@app/") ? path.join(APP_SRC, name.slice(5)) : name.startsWith(".") ? path.resolve(path.dirname(file), name) : null;
    if (!target) {
      if (file.startsWith(APP_SRC)) packages.add(name);
      continue;
    }
    const found = resolve(target);
    assert.ok(found, `${name} in ${file}`);
    if (found.startsWith(APP_SRC) && !files.has(found)) {
      files.add(found);
      queue.push(found);
    }
  }
}

test("the film uses the app's chart code and nothing else of the app", () => {
  assert.deepEqual([...files].map((f) => path.relative(APP_SRC, f)).sort(), SHARED);
  assert.deepEqual([...packages], ["react"]);
});

test("the worker's image is built with exactly those files", { skip: !existsSync(path.join(ROOT, "..", "deploy")) && "not in the repository" }, () => {
  const copied = readFileSync(path.join(ROOT, "..", "deploy", "render-worker", "Dockerfile"), "utf8").match(/frontend\/src\/(lib|components)\/[\w/]+\.tsx?/g);
  assert.deepEqual(copied.map((f) => f.replace("frontend/src/", "")).sort(), SHARED);
});

test("only embedded pictures are accepted", () => {
  assert.ok(picturesAreEmbedded({ data: { photos: [{ src: "data:image/png;base64,AAAA" }, { src: null }] } }));
  for (const src of ["https://example.org/a.png", "file:///etc/passwd", "//x/y.png", "data:text/html;base64,AA", 7]) assert.ok(!picturesAreEmbedded({ data: { photos: [{ src }] } }), String(src));
});
