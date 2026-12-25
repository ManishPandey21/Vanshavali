import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import en from "./locales/en.json";

/** Every text asked for by name in the code exists, so nobody ever reads "geo.pin.centre" on screen. */
const has = (key: string): boolean => {
  let at: unknown = en;
  const parts = key.split(".");
  for (const p of parts.slice(0, -1)) at = at && typeof at === "object" ? (at as Record<string, unknown>)[p] : undefined;
  const last = parts[parts.length - 1]!;
  return !!at && typeof at === "object" && [last, `${last}_one`, `${last}_other`].some((k) => k in (at as object));
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\.|\.d\.ts$/.test(f.name) ? [path.join(dir, f.name)] : []));

describe("text keys", () => {
  it("all exist", () => {
    const missing: string[] = [];
    for (const f of files(path.resolve(__dirname, ".."))) {
      const src = readFileSync(f, "utf8");
      // t("a.b") and both sides of t(x ? "a.b" : "c.d")
      for (const call of src.matchAll(/(?<![\w.])t\(((?:[^()"`]|"[^"]*")*?"[^"]*")/g))
        for (const [, key] of call[1]!.matchAll(/(?:^|\?|:|\?\?)\s*"([a-zA-Z]\w*(?:\.\w+)+)"/g)) if (!has(key!)) missing.push(`${path.basename(f)}: ${key}`);
    }
    expect([...new Set(missing)]).toEqual([]);
  });
});
