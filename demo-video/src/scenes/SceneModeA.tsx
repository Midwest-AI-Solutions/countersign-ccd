import React from "react";
import { Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { BrowserWindow, HighlightBox, SceneBackdrop, SceneEyebrow } from "../components/FrameChrome";
import { COLORS, FONT_MONO } from "../theme";

export const SceneModeA: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const windowEnter = spring({ frame: frame - 5, fps, config: { damping: 200 } });
  const subtleZoom = interpolate(frame, [0, 720], [1.0, 1.045], {
    extrapolateRight: "clamp",
  });

  return (
    <SceneBackdrop accent="rose">
      <Sequence from={10}>
        <Audio src={staticFile("audio/scene2.mp3")} />
      </Sequence>

      <div
        style={{
          padding: "46px 76px",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 24,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <SceneEyebrow
            step="Act 1 · Live Exploit"
            title="Mode A: Email-OTP HITL Bypassed in Seconds"
            accent="rose"
          />
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 15,
              color: COLORS.rose,
              padding: "6px 14px",
              borderRadius: 10,
              border: `1px solid ${COLORS.roseBorder}`,
              backgroundColor: COLORS.roseSoft,
            }}
          >
            LIVE RECORDING · VULNERABLE BASELINE
          </div>
        </div>

        {/* Real Live App Capture with Pixel-Measured Callouts */}
        <BrowserWindow
          url="https://countersign-ccd.eatwyg1gxyxbc.us-east-1.cs.amazonlightsail.com  ·  Mode A (Vulnerable Email OTP)"
          style={{
            flex: 1,
            opacity: windowEnter,
            transform: `translateY(${interpolate(windowEnter, [0, 1], [24, 0])}px)`,
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              backgroundColor: "#09090b",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "relative",
                height: "100%",
                aspectRatio: "16 / 10",
                transform: `scale(${subtleZoom})`,
                transformOrigin: "68% 62%",
              }}
            >
              <Img
                src={staticFile("captures/cap-mode-a-exploit.png")}
                style={{ width: "100%", height: "100%", display: "block" }}
              />

              {/* Callout 1: Stolen 6-digit OTP in Email Inbox */}
              <HighlightBox
                leftPct={56.8}
                topPct={72.0}
                widthPct={32.2}
                heightPct={20.2}
                label="1. Agent harvests 6-digit OTP (987755) from inbox"
                color={COLORS.rose}
                delayFrames={240}
                labelPosition="top"
              />

              {/* Callout 2: Cap Escalated 25 -> 500 */}
              <HighlightBox
                leftPct={57.5}
                topPct={51.5}
                widthPct={30.8}
                heightPct={5.2}
                label="2. Self-escalates cap: 25 → 500 EUDemo"
                color={COLORS.amber}
                delayFrames={405}
                labelPosition="top"
              />
            </div>
          </div>
        </BrowserWindow>
      </div>
    </SceneBackdrop>
  );
};
