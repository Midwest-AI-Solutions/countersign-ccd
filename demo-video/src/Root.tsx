import React from "react";
import { Composition } from "remotion";
import { CountersignDemo } from "./CountersignDemo";
import { TOTAL_FRAMES } from "./theme";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CountersignDemo"
      component={CountersignDemo}
      durationInFrames={TOTAL_FRAMES}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
