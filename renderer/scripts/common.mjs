// Shared helpers for the renderer CLI scripts.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BUNDLE_DIR = path.join(ROOT, "build", "film");

/** The app's own chart code, imported and never copied (ADR-0051 §1). What it may bring with it is
 *  limited by scripts/shared.test.mjs. Packages always come from this folder. */
export const APP_SRC = path.resolve(ROOT, "..", "frontend", "src");

/** Chromium to drive, in this order: PRODUCER_HEADLESS_SHELL_PATH (HyperFrames' own setting; the
 *  worker's image and CI set it), Playwright's headless shell if it is here, else null (HyperFrames
 *  then looks for the one Puppeteer installed).
 *
 *  Never a system Chromium (/usr/bin/chromium, /usr/bin/chromium-browser): what those are depends
 *  on the host (a snap stub on Ubuntu, a different build on each CI runner image). */
export function browserExecutable() {
  if (process.env.PRODUCER_HEADLESS_SHELL_PATH) return process.env.PRODUCER_HEADLESS_SHELL_PATH;
  const playwrightShell = "/opt/pw-browsers/chromium_headless_shell";
  return existsSync(playwrightShell) ? playwrightShell : null;
}
