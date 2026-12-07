import React from "react";
import { Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CheckCircle2, FileCheck2, Lock } from "lucide-react";
import { BrowserWindow, HighlightBox, SceneBackdrop, SceneEyebrow } from "../components/FrameChrome";
import { COLORS, FONT_MONO } from "../theme";

export const SceneProof: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const explorerEnter = spring({ frame: frame - 6, fps, config: { damping: 200 } });
  const card1 = spring({ frame: frame - 420, fps, config: { damping: 18 } });
  const card2 = spring({ frame: frame - 540, fps, config: { damping: 18 } });
  const card3 = spring({ frame: frame - 640, fps, config: { damping: 18 } });

  return (
    <SceneBackdrop accent="emerald">
      <Sequence from={10}>
        <Audio src={staticFile("audio/scene5.mp3")} />
      </Sequence>

      <div
        style={{
          padding: "44px 72px",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 22,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <SceneEyebrow
            step="Act 4 · On-Chain Proof & Tamper Defense"
            title="Live Concordium Testnet Finality on CCDExplorer"
          />
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 14,
              color: COLORS.emerald,
              padding: "6px 14px",
              borderRadius: 10,
              border: `1px solid ${COLORS.emeraldBorder}`,
              backgroundColor: COLORS.emeraldSoft,
            }}
          >
            BLOCK #51,770,596 · TX 6625322F...699221D
          </div>
        </div>

        {/* Real Live CCDExplorer Capture */}
        <BrowserWindow
          url="https://ccdexplorer.io/testnet/transaction/6625322ff8a6c81dcfc86761752c82f8aa46deb1379fd59ae7bd00157699221d"
          style={{
            height: 640,
            opacity: explorerEnter,
            transform: `translateY(${interpolate(explorerEnter, [0, 1], [20, 0])}px)`,
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              backgroundColor: "#0e1015",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div style={{ position: "relative", height: "100%", aspectRatio: "16 / 10" }}>
              <Img
                src={staticFile("captures/cap-ccdexplorer-tx.png")}
                style={{ width: "100%", height: "100%", display: "block" }}
              />

              {/* Callout 1: Sponsored Account Transaction Success */}
              <HighlightBox
                leftPct={5.0}
                topPct={19.5}
                widthPct={21.5}
                heightPct={4.8}
                label="Gas-Sponsored L1 Transaction · Success"
                color={COLORS.emerald}
                delayFrames={110}
                labelPosition="top"
              />

              {/* Callout 2: Transferred 120.000000 EUDemo */}
              <HighlightBox
                leftPct={49.8}
                topPct={27.2}
                widthPct={45.8}
                heightPct={16.0}
                label="120.00 PLT settled from 0 CCD gasless agent"
                color={COLORS.emerald}
                delayFrames={210}
                labelPosition="bottom"
              />

              {/* Callout 3: Sponsor Paid Gas */}
              <HighlightBox
                leftPct={5.2}
                topPct={56.2}
                widthPct={43.8}
                heightPct={10.5}
                label="Facilitator Sponsor paid 8.52 CCD gas"
                color={COLORS.amber}
                delayFrames={300}
                labelPosition="bottom"
              />
            </div>
          </div>
        </BrowserWindow>

        {/* Bottom 3-Part Cryptographic Guarantee Strip */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 22 }}>
          <div
            style={{
              backgroundColor: COLORS.surface,
              border: `1px solid ${COLORS.emeraldBorder}`,
              borderRadius: 16,
              padding: "20px 24px",
              opacity: frame < 420 ? 0.2 : card1,
              transform: `translateY(${interpolate(card1, [0, 1], [16, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <CheckCircle2 size={20} color={COLORS.emerald} />
              <span style={{ fontSize: 18, fontWeight: 700 }}>Hardware Receipt Anchored</span>
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.emerald, marginTop: 8 }}>
              ihitl:v1:e2996ac08dc64041b81ed3494a500afe
            </div>
          </div>

          <div
            style={{
              backgroundColor: COLORS.surface,
              border: `1px solid ${COLORS.roseBorder}`,
              borderRadius: 16,
              padding: "20px 24px",
              opacity: frame < 540 ? 0.2 : card2,
              transform: `translateY(${interpolate(card2, [0, 1], [16, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Lock size={20} color={COLORS.rose} />
              <span style={{ fontSize: 18, fontWeight: 700 }}>TOCTOU Swap (999) Blocked</span>
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.rose, marginTop: 8 }}>
              403 ERR_IHITL_TOCTOU_AMOUNT_MISMATCH
            </div>
          </div>

          <div
            style={{
              backgroundColor: COLORS.surface,
              border: `1px solid ${COLORS.borderStrong}`,
              borderRadius: 16,
              padding: "20px 24px",
              opacity: frame < 640 ? 0.2 : card3,
              transform: `translateY(${interpolate(card3, [0, 1], [16, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FileCheck2 size={20} color={COLORS.emerald} />
              <span style={{ fontSize: 18, fontWeight: 700 }}>EU AI Act Art. 12 &amp; 14</span>
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.muted, marginTop: 8 }}>
              SHA-256 hash-chained SQLite audit export
            </div>
          </div>
        </div>
      </div>
    </SceneBackdrop>
  );
};
