import React from "react";
import { Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArrowRight, Fingerprint, ShieldCheck, Smartphone, Wallet, Zap } from "lucide-react";
import { BrowserWindow, SceneBackdrop, SceneEyebrow } from "../components/FrameChrome";
import { COLORS, FONT_MONO } from "../theme";

export const SceneArchitecture: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardEnter = spring({ frame: frame - 8, fps, config: { damping: 200 } });
  const flowEnter = spring({ frame: frame - 350, fps, config: { damping: 200 } });

  const nodes = [
    {
      icon: Wallet,
      tag: "GASLESS AGENT",
      title: "0.00 CCD Wallet",
      sub: "4poH...RGWg · Holds PLT only",
      accent: COLORS.text,
      delay: 375,
    },
    {
      icon: Zap,
      tag: "SPONSOR GATE",
      title: "x402 Facilitator",
      sub: "Checks CIS-8004 + ZK + Cap",
      accent: COLORS.amber,
      delay: 445,
    },
    {
      icon: Smartphone,
      tag: "OUT-OF-BAND I-HITL",
      title: "iPhone Face ID",
      sub: "P-256 Enclave · UV=1 Biometric",
      accent: COLORS.emerald,
      delay: 520,
    },
    {
      icon: ShieldCheck,
      tag: "FINALITY",
      title: "Concordium L1",
      sub: "Sponsored PLT + ihitl:v1 Memo",
      accent: COLORS.emerald,
      delay: 595,
    },
  ];

  return (
    <SceneBackdrop accent="emerald">
      <Sequence from={10}>
        <Audio src={staticFile("audio/scene3.mp3")} />
      </Sequence>

      <div
        style={{
          padding: "46px 76px",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 24,
          boxSizing: "border-box",
        }}
      >
        <SceneEyebrow
          step="Act 2 · Concordium Architecture"
          title="CIS-8004 Verified Identity + Gasless Sponsored Isolation"
        />

        {/* Top Row: Real CIS-8004 Registry Capture + Verification Specs */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.35fr 0.85fr",
            gap: 28,
            height: 520,
            opacity: cardEnter,
            transform: `translateY(${interpolate(cardEnter, [0, 1], [24, 0])}px)`,
          }}
        >
          <BrowserWindow url="https://testnet-agent-registry.concordium.com/dashboard  ·  Contract #12802">
            <Img
              src={staticFile("captures/cap-cis8004.png")}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top left" }}
            />
          </BrowserWindow>

          <div
            style={{
              backgroundColor: COLORS.surface,
              border: `1px solid ${COLORS.border}`,
              borderRadius: 20,
              padding: 32,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  color: COLORS.emerald,
                  backgroundColor: COLORS.emeraldSoft,
                  border: `1px solid ${COLORS.emeraldBorder}`,
                  borderRadius: 999,
                  padding: "6px 14px",
                }}
              >
                <ShieldCheck size={16} /> VERIFIED ON-CHAIN · TESTNET
              </div>
              <h2 style={{ fontSize: 34, fontWeight: 700, margin: "18px 0 8px 0", lineHeight: 1.15 }}>
                CIS-8004 Agent #1838
              </h2>
              <p style={{ fontSize: 18, color: COLORS.muted, lineHeight: 1.5, margin: 0 }}>
                Verified live against Concordium&apos;s hosted Agent Registry MCP badge-check API on every x402 payment.
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14, fontFamily: FONT_MONO, fontSize: 15 }}>
              {[
                ["Badge ID", "JyP9Ukn5ZnJhPE2jXMiYQ"],
                ["Registry Contract", "12802,0 (Concordium Testnet)"],
                ["ZK Proof", "Age 18+ · CH/EU · 0 PII"],
                ["Agent Gas Balance", "0.000000 CCD (Gasless)"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    borderTop: `1px solid ${COLORS.border}`,
                    paddingTop: 12,
                  }}
                >
                  <span style={{ color: COLORS.subtle }}>{k}</span>
                  <span style={{ color: k === "Agent Gas Balance" ? COLORS.emerald : COLORS.text, fontWeight: 600 }}>
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Row: 4-Node Cryptographic Flow */}
        <div
          style={{
            backgroundColor: COLORS.surface,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 20,
            padding: "26px 32px",
            opacity: flowEnter,
            transform: `translateY(${interpolate(flowEnter, [0, 1], [24, 0])}px)`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18 }}>
            {nodes.map((node, i) => {
              const Icon = node.icon;
              const ns = spring({ frame: Math.max(0, frame - node.delay), fps, config: { damping: 18 } });
              return (
                <React.Fragment key={node.tag}>
                  <div
                    style={{
                      flex: 1,
                      backgroundColor: "#0c0c0e",
                      border: `1px solid ${i === 2 ? COLORS.emeraldBorder : COLORS.border}`,
                      borderRadius: 16,
                      padding: "20px 22px",
                      opacity: frame < node.delay ? 0.25 : interpolate(ns, [0, 1], [0.25, 1]),
                      transform: `scale(${interpolate(ns, [0, 1], [0.96, 1])})`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <Icon size={20} color={node.accent} />
                      <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: node.accent, fontWeight: 700 }}>
                        {node.tag}
                      </span>
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 700, marginTop: 10 }}>{node.title}</div>
                    <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.muted, marginTop: 4 }}>
                      {node.sub}
                    </div>
                  </div>
                  {i < nodes.length - 1 && <ArrowRight size={24} color={COLORS.subtle} style={{ flexShrink: 0 }} />}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>
    </SceneBackdrop>
  );
};
