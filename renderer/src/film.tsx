/** The page HyperFrames films: it draws the frame that belongs to the time it is asked for. */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { EventTimeline } from "./compositions/EventTimeline";
import { FamilyTree } from "./compositions/FamilyTree";
import { FanChart } from "./compositions/FanChart";
import { LifespanTimeline } from "./compositions/LifespanTimeline";
import { PedigreeChart } from "./compositions/PedigreeChart";
import { fontsReady } from "./fonts";
import { filmFrames } from "./plan";
import { StageContext } from "./stage";
import { FPS } from "./timing";
import type { RenderProps } from "./types";

const COMPOSITIONS = { EventTimeline, FamilyTree, FanChart, LifespanTimeline, PedigreeChart };

const root = document.getElementById("root")!;
const bytes = Uint8Array.from(atob(document.getElementById("payload")!.textContent!.trim()), (c) => c.charCodeAt(0));
const { composition, props } = JSON.parse(new TextDecoder().decode(bytes)) as { composition: keyof typeof COMPOSITIONS; props: RenderProps };
const Composition = COMPOSITIONS[composition];
const durationInFrames = filmFrames(props);
const react = createRoot(root);

async function decoded() {
  await Promise.all([...root.querySelectorAll("img")].map((i) => i.decode()));
}
function draw(seconds: number) {
  const frame = Math.min(durationInFrames - 1, Math.max(0, Math.round(seconds * FPS)));
  flushSync(() =>
    react.render(
      <StageContext.Provider value={{ frame, durationInFrames }}>
        <Composition {...props} />
      </StageContext.Provider>,
    ),
  );
}

let ready = false;
window.addEventListener("hf-seek", (event) => {
  const { time, waitUntil } = (event as CustomEvent<{ time: number; waitUntil?: (work: Promise<unknown>) => void }>).detail;
  if (ready) {
    draw(time);
    if (root.querySelector("img")) waitUntil?.(decoded());
  } else {
    // nothing is drawn, and no name measured, before the letters are there
    waitUntil?.(fontsReady.then(() => ((ready = true), draw(time), decoded())));
  }
});
