// The compositions' own TypeScript, loaded in Node for the tests (`@app` as in the bundle).
import { build } from "esbuild";
import path from "node:path";
import { APP_SRC, ROOT } from "./common.mjs";

export async function load(code) {
  const out = await build({
    stdin: { contents: code, resolveDir: path.join(ROOT, "src"), loader: "tsx" },
    bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic",
    alias: { "@app": APP_SRC }, nodePaths: [path.join(ROOT, "node_modules")], logLevel: "error",
  });
  const module = { exports: {} };
  const { createRequire } = await import("node:module");
  new Function("module", "exports", "require", out.outputFiles[0].text)(module, module.exports, createRequire(path.join(ROOT, "src", "index.js")));
  return module.exports;
}
