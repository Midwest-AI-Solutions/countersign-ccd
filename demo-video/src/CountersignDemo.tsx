import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { SceneHook } from "./scenes/SceneHook";
import { SceneModeA } from "./scenes/SceneModeA";
import { SceneArchitecture } from "./scenes/SceneArchitecture";
import { SceneModeBFaceId } from "./scenes/SceneModeBFaceId";
import { SceneProof } from "./scenes/SceneProof";
import { SceneOutro } from "./scenes/SceneOutro";
import { COLORS, SCENE_DURATIONS, TOTAL_FRAMES, TRANSITION_FRAMES } from "./theme";

export const CountersignDemo: React.FC = () => {
  const frame = useCurrentFrame();
  const progressPct = Math.min(100, (frame / TOTAL_FRAMES) * 100);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg }}>
      <TransitionSeries>
        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.scene1}>
          <SceneHook />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.scene2}>
          <SceneModeA />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.scene3}>
          <SceneArchitecture />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.scene4}>
          <SceneModeBFaceId />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.scene5}>
          <SceneProof />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.scene6}>
          <SceneOutro />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      {/* Subtle 3px timeline progress hairline */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 4,
          backgroundColor: "rgba(255,255,255,0.06)",
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: "100%",
            backgroundColor: COLORS.emerald,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
