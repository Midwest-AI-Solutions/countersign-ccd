import React from "react";
import { Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { AlertTriangle, Fingerprint, Lock, Mail, ShieldCheck, Smartphone } from "lucide-react";
import { SceneBackdrop, SceneEyebrow } from "../components/FrameChrome";
import { COLORS, FONT_MONO } from "../theme";

export const SceneHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headlineSpring = spring({ frame: frame - 8, fps, config: { damping: 200 } });
  const subSpring = spring({ frame: frame - 24, fps, config: { damping: 200 } });
  const leftCardSpring = spring({ frame: frame - 140, fps, config: { damping: 200 } });
  const rightCardSpring = spring({ frame: frame - 270, fps, config: { damping: 200 } });

  const breachProgress = interpolate(frame, [210, 310], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <SceneBackdrop accent="emerald">
      <Sequence from={10}>
        <Audio src={staticFile("audio/scene1.mp3")} />
      </Sequence>

      <div
        style={{
          padding: "76px 96px",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          boxSizing: "border-box",
        }}
      >
        {/* Top Eyebrow */}
        <SceneEyebrow
          step="Concordium Trusted Agents Hackathon"
          title="Implementing Breckenridge, Vilardell, Wang, Zhang & Ari Juels (arXiv:2610.35835)"
        />

        {/* Hero Headline */}
        <div style={{ maxWidth: 1440 }}>
          <h1
            style={{
              fontSize: 82,
              fontWeight: 700,
              lineHeight: 1.04,
              letterSpacing: "-0.03em",
              margin: 0,
              color: COLORS.text,
              opacity: headlineSpring,
              transform: `translateY(${interpolate(headlineSpring, [0, 1], [32, 0])}px)`,
            }}
          >
            Countersign-CCD
          </h1>
          <p
            style={{
              fontSize: 34,
              fontWeight: 400,
              lineHeight: 1.35,
              color: COLORS.muted,
              margin: "22px 0 0 0",
              maxWidth: 1220,
              opacity: subSpring,
              transform: `translateY(${interpolate(subSpring, [0, 1], [24, 0])}px)`,
            }}
          >
            <span style={{ color: COLORS.emerald, fontWeight: 600 }}>Inalienable Human-in-the-Loop</span>{" "}
            payment guardrails for Concordium CIS-8004 agents and x402 stablecoin settlements.
          </p>
        </div>

        {/* Contrast Comparison Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 36 }}>
          {/* Broken HITL */}
          <div
            style={{
              backgroundColor: COLORS.surface,
              border: `1px solid ${COLORS.roseBorder}`,
              borderRadius: 22,
              padding: 36,
              opacity: leftCardSpring,
              transform: `translateY(${interpolate(leftCardSpring, [0, 1], [36, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 12,
                    backgroundColor: COLORS.roseSoft,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AlertTriangle size={24} color={COLORS.rose} />
                </div>
                <div>
                  <div style={{ fontSize: 24, fontWeight: 600, color: COLORS.text }}>
                    Conventional HITL (Broken)
                  </div>
                  <div style={{ fontFamily: FONT_MONO, fontSize: 15, color: COLORS.rose }}>
                    Shared Email / Slack / Browser Session
                  </div>
                </div>
              </div>
              <Mail size={24} color={COLORS.rose} />
            </div>

            <p style={{ fontSize: 21, lineHeight: 1.5, color: COLORS.muted, margin: "22px 0 24px 0" }}>
              AI agents with routine inbox or browser tools intercept their own approval OTPs and escalate spending limits without human awareness.
            </p>

            {/* Animated Breach Bar */}
            <div
              style={{
                height: 10,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.06)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${breachProgress * 100}%`,
                  height: "100%",
                  backgroundColor: COLORS.rose,
                  borderRadius: 999,
                }}
              />
            </div>
            <div
              style={{
                marginTop: 10,
                fontFamily: FONT_MONO,
                fontSize: 15,
                color: COLORS.rose,
                display: "flex",
                justifyContent: "space-between",
              }}
            >
              <span>read_user_inbox() → steals 6-digit OTP</span>
              <span>CAP: 25 → 500</span>
            </div>
          </div>

          {/* Countersign-CCD I-HITL */}
          <div
            style={{
              backgroundColor: COLORS.surface,
              border: `1px solid ${COLORS.emeraldBorder}`,
              borderRadius: 22,
              padding: 36,
              opacity: rightCardSpring,
              transform: `translateY(${interpolate(rightCardSpring, [0, 1], [36, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 12,
                    backgroundColor: COLORS.emeraldSoft,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Fingerprint size={24} color={COLORS.emerald} />
                </div>
                <div>
                  <div style={{ fontSize: 24, fontWeight: 600, color: COLORS.text }}>
                    Countersign-CCD (I-HITL)
                  </div>
                  <div style={{ fontFamily: FONT_MONO, fontSize: 15, color: COLORS.emerald }}>
                    0 CCD Gasless Agent + Isolated iPhone Face ID
                  </div>
                </div>
              </div>
              <Smartphone size={24} color={COLORS.emerald} />
            </div>

            <p style={{ fontSize: 21, lineHeight: 1.5, color: COLORS.muted, margin: "22px 0 24px 0" }}>
              The agent holds zero CCD gas. Over-cap x402 transfers stay cryptographically blocked until the owner signs the exact SHA-256 intent hash on their iPhone.
            </p>

            <div style={{ display: "flex", gap: 12, fontFamily: FONT_MONO, fontSize: 14 }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 12px",
                  borderRadius: 10,
                  backgroundColor: COLORS.emeraldSoft,
                  color: COLORS.emerald,
                }}
              >
                <ShieldCheck size={15} /> CIS-8004 #1838
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 12px",
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.06)",
                  color: COLORS.text,
                }}
              >
                <Lock size={15} /> P-256 Secure Enclave UV=1
              </span>
            </div>
          </div>
        </div>
      </div>
    </SceneBackdrop>
  );
};
