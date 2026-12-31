// Builds the film page once (page.js, page.css, fonts) and the planner for Node, so that a render
// starts in seconds and needs no source code.
import { build } from "esbuild";
import { rmSync } from "node:fs";
import path from "node:path";
import { APP_SRC, BUNDLE_DIR, ROOT } from "./common.mjs";

rmSync(BUNDLE_DIR, { recursive: true, force: true });
const common = {
  bundle: true, minify: true, jsx: "automatic", logLevel: "error", legalComments: "linked",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@app": APP_SRC }, nodePaths: [path.join(ROOT, "node_modules")],
};
await Promise.all([
  build({ ...common, entryPoints: { page: path.join(ROOT, "src", "film.tsx") }, outdir: BUNDLE_DIR, format: "iife", target: "chrome120", loader: { ".woff2": "file", ".woff": "empty" }, assetNames: "fonts/[name]" }),
  build({ ...common, entryPoints: { plan: path.join(ROOT, "src", "plan.ts") }, outdir: BUNDLE_DIR, format: "esm", platform: "node", outExtension: { ".js": ".mjs" } }),
]);
console.log(JSON.stringify({ bundle: BUNDLE_DIR }));
