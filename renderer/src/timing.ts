import type { ChartData } from "./types";

export const FPS = 30;
export const TITLE_SECONDS = 2.5;
export const OUTRO_SECONDS = 2;
export const MAX_SECONDS = 300;

/** Seconds of chart animation after the title card. A family tree has a plan of its own (camera.ts). */
export function chartSeconds(data: Exclude<ChartData, { kind: "family_tree" }>): number {
  switch (data.kind) {
    case "fan":
    case "pedigree":
      return 1.2 * Math.max(1, data.generations) + 2;
    case "lifespan":
      return 8 + 0.35 * data.rows.length;
    case "event_timeline":
      return Math.max(4, 4 * data.events.length);
  }
}

export function totalFrames(data: Exclude<ChartData, { kind: "family_tree" }>): number {
  const seconds = Math.min(MAX_SECONDS, TITLE_SECONDS + chartSeconds(data) + OUTRO_SECONDS);
  return Math.round(seconds * FPS);
}

export const TITLE_FRAMES = Math.round(TITLE_SECONDS * FPS);
