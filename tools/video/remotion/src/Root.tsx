// The one composition: everything it draws comes from plan.json (made by plan.py), passed as props.
import { Composition } from "remotion";
import { Video, Plan } from "./Video";

const blank: Plan = { width: 1290, height: 2796, fps: 60, durationInFrames: 60, shots: [], taps: [], rings: [], caps: [], end: null, audio: null };

export const Root = () => (
  <>
  <Composition
    id="Video"
    component={Video}
    defaultProps={blank}
    durationInFrames={60}
    fps={60}
    width={1290}
    height={2796}
    calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, props.durationInFrames), fps: props.fps, width: props.width, height: props.height })}
  />
  <Composition
    id="Instagram"
    component={Video}
    defaultProps={{ ...blank, layout: "instagram" }}
    durationInFrames={60}
    fps={60}
    width={1080}
    height={1920}
    calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, props.durationInFrames), fps: props.fps, width: 1080, height: 1920, props: { ...props, layout: "instagram" as const } })}
  />
  </>
);
