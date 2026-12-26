/** Everything that is known about a film before it is drawn. Runs in Node (render script) and in the page. */
import { drawFamily, planFamily, summarise } from "./family";
import { FPS, OUTRO_SECONDS, TITLE_FRAMES, fanKinFrame, slotFrame, totalFrames } from "./timing";
import type { RenderProps } from "./types";

export { FPS };
export const WIDTH = 1280;
export const HEIGHT = 720;

const treeFrames = (frames: number) => TITLE_FRAMES + frames + OUTRO_SECONDS * FPS;

export function filmFrames({ data }: RenderProps): number {
  return data.kind === "family_tree" ? treeFrames(planFamily(drawFamily(data), data.kin?.path).frames) : totalFrames(data);
}

export interface Description {
  frames: number;
  posterFrame: number;
  /** Honest counts for the person who asked for the film. */
  notes: Record<string, number>;
  /** For the music: the frames at which people appear, and where the closing relationship begins. */
  beats: number[];
  finale: number | null;
}

/** Length, the frame that shows the film best, what it could not show, and its rhythm. */
export function describe({ data }: RenderProps): Description {
  if (data.kind !== "family_tree") {
    const frames = totalFrames(data);
    const finale = data.kind === "fan" && data.kin ? fanKinFrame(data) : null;
    const beats = data.kind === "fan" || data.kind === "pedigree" ? data.nodes.map((n) => slotFrame(data, n.slot)).sort((a, b) => a - b) : [];
    return { frames, posterFrame: finale ? frames - 2 * FPS : Math.round(frames * 0.72), notes: {}, beats, finale };
  }
  const plan = planFamily(drawFamily(data), data.kin?.path);
  return { frames: treeFrames(plan.frames), ...summarise(plan, TITLE_FRAMES), beats: [...plan.born.values()].map((f) => f + TITLE_FRAMES).sort((a, b) => a - b), finale: plan.kin && plan.kin.arrive + TITLE_FRAMES };
}
