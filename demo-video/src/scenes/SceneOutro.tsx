import React from "react";
import { Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Fingerprint, Globe, Layers, ShieldCheck } from "lucide-react";
import { SceneBackdrop, SceneEyebrow } from "../components/FrameChrome";
import { COLORS, FONT_MONO } from "../theme";

export const SceneOutro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleSpring = spring({ frame: frame - 8, fps, config: { damping: 200 } });
  const cardsSpring = spring({ frame: frame - 40, fps, config: { damping: 200 } });
  const ctaSpring = spring({ frame: frame - 140, fps, config: { damping: 200 } });

  const steps = [
    {
      phase: "WEEKS 1–2",
      title: "Concordium Mainnet & VNX VCHF",
      desc: "Switch Registry 12802,0 → 10082,0 and set PAYMENT_TOKEN_ID=VCHF for regulated Swiss Franc settlement.",
    },
    {
      phase: "WEEKS 3–4",
      title: "HSM Custody & On-Chain P-256 Policy",
      desc: "HSM-backed sponsor signer + optional Rust PLT policy module supporting M-of-N institutional quorums.",
    },
    {
      phase: "WEEKS 5–8",
      title: "Drop-In @x402/concordium SDK",
      desc: "One-line I-HITL middleware for MCP, Codex, LangGraph, and OpenClaw agents with FINMA/EU AI Act exports.",
    },
  ];

  return (
    <SceneBackdrop accent="emerald">
      <Sequence from={10}>
        <Audio src={staticFile("audio/scene6.mp3")} />
      </Sequence>

      <div
        style={{
          padding: "70px 96px",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          boxSizing: "border-box",
        }}
      >
        <SceneEyebrow step="Path to Production" title="Concordium Mainnet & VNX VCHF Regulated Stablecoin Ready" />

        <div
          style={{
            opacity: titleSpring,
            transform: `translateY(${interpolate(titleSpring, [0, 1], [28, 0])}px)`,
          }}
        >
          <h1
            style={{
              fontSize: 72,
              fontWeight: 700,
              letterSpacing: "-0.03em",
              lineHeight: 1.06,
              margin: 0,
            }}
          >
            Autonomous agents you can{" "}
            <span style={{ color: COLORS.emerald }}>actually trust.</span>
          </h1>
        </div>

        {/* 3 Roadmap Milestones */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 24,
            opacity: cardsSpring,
            transform: `translateY(${interpolate(cardsSpring, [0, 1], [24, 0])}px)`,
          }}
        >
          {steps.map((s) => (
            <div
              key={s.phase}
              style={{
                backgroundColor: COLORS.surface,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 18,
                padding: 28,
              }}
            >
              <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 700, color: COLORS.emerald }}>
                {s.phase}
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 10 }}>{s.title}</div>
              <p style={{ fontSize: 17, color: COLORS.muted, lineHeight: 1.5, margin: "10px 0 0 0" }}>
                {s.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Permanent Links Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: COLORS.surface,
            border: `1px solid ${COLORS.emeraldBorder}`,
            borderRadius: 20,
            padding: "26px 36px",
            opacity: ctaSpring,
            transform: `translateY(${interpolate(ctaSpring, [0, 1], [20, 0])}px)`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                backgroundColor: COLORS.emeraldSoft,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Fingerprint size={28} color={COLORS.emerald} />
            </div>
            <div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>Countersign-CCD</div>
              <div style={{ fontSize: 16, color: COLORS.muted }}>
                Open-source · MIT License · Concordium Trusted Agents Hackathon
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end", fontFamily: FONT_MONO, fontSize: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: COLORS.emerald, fontWeight: 600 }}>
              <Globe size={18} />
              https://countersign-ccd.eatwyg1gxyxbc.us-east-1.cs.amazonlightsail.com
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: COLORS.text }}>
              <Layers size={18} color={COLORS.muted} />
              github.com/Midwest-AI-Solutions/countersign-ccd
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: COLORS.muted, fontSize: 14 }}>
              <ShieldCheck size={16} color={COLORS.emerald} />
              CIS-8004 Agent #1838 · Live Testnet Tx 6625322f...699221d
            </div>
          </div>
        </div>
      </div>
    </SceneBackdrop>
  );
};
