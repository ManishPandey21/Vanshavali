import type { ChartData, FanPayload, PedigreePayload } from "./types";

export const FPS = 30;
export const TITLE_SECONDS = 2.5;
export const OUTRO_SECONDS = 2;
export const MAX_SECONDS = 300;

/** The closing relationship of a fan chart: traced, then read. */
const KIN_SECONDS = 5;
const RING = 1.2 * 0.8 * FPS;

/** Rings that hold somebody, and one more to say that the search goes on (ADR-0055 §5). */
export function fanRings(data: FanPayload): number {
  const last = Math.max(0, ...data.nodes.map((n) => n.generation));
  return Math.min(Math.max(1, data.generations), last + 1);
}
/** Frame at which someone in a fan or pedigree appears. */
export const slotFrame = (_: FanPayload | PedigreePayload, slot: number) => TITLE_FRAMES + Math.round(Math.floor(Math.log2(slot)) * RING);
export const fanKinFrame = (data: FanPayload) => TITLE_FRAMES + Math.round(fanRings(data) * RING + 1.5 * FPS);

/** Seconds of chart animation after the title card. A family tree has a plan of its own (camera.ts). */
export function chartSeconds(data: Exclude<ChartData, { kind: "family_tree" }>): number {
  switch (data.kind) {
    case "fan":
      return 1.2 * 0.8 * fanRings(data) + 1.2 + (data.kin ? KIN_SECONDS : 1.5);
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
