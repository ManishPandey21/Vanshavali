import { Composition, type CalculateMetadataFunction } from "remotion";
import { EventTimeline } from "./compositions/EventTimeline";
import { FamilyTree } from "./compositions/FamilyTree";
import { FanChart } from "./compositions/FanChart";
import { LifespanTimeline } from "./compositions/LifespanTimeline";
import { PedigreeChart } from "./compositions/PedigreeChart";
import { SAMPLE_PROPS } from "./sample";
import { drawFamily, planFamily, summarise } from "./family";
import { FPS, OUTRO_SECONDS, TITLE_FRAMES, totalFrames } from "./timing";
import type { RenderProps } from "./types";

const metadata: CalculateMetadataFunction<RenderProps> = ({ props }) => {
  if (props.data.kind !== "family_tree") return { durationInFrames: totalFrames(props.data) };
  const plan = planFamily(drawFamily(props.data));
  return { durationInFrames: TITLE_FRAMES + plan.frames + OUTRO_SECONDS * FPS, props: { ...props, summary: summarise(plan, TITLE_FRAMES) } };
};

const common = { fps: FPS, width: 1280, height: 720, durationInFrames: 300, calculateMetadata: metadata };

export function Root() {
  return (
    <>
      <Composition id="FanChart" component={FanChart} defaultProps={SAMPLE_PROPS.fan} {...common} />
      <Composition id="PedigreeChart" component={PedigreeChart} defaultProps={SAMPLE_PROPS.pedigree} {...common} />
      <Composition id="FamilyTree" component={FamilyTree} defaultProps={SAMPLE_PROPS.family_tree} {...common} />
      <Composition id="LifespanTimeline" component={LifespanTimeline} defaultProps={SAMPLE_PROPS.lifespan} {...common} />
      <Composition id="EventTimeline" component={EventTimeline} defaultProps={SAMPLE_PROPS.event_timeline} {...common} />
    </>
  );
}
