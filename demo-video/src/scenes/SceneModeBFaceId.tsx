import React from "react";
import { Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CheckCircle2, Fingerprint } from "lucide-react";
import { BrowserWindow, HighlightBox, SceneBackdrop, SceneEyebrow } from "../components/FrameChrome";
import { COLORS, FONT_MONO } from "../theme";

export const SceneModeBFaceId: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const deskSpring = spring({ frame: frame - 6, fps, config: { damping: 200 } });
  const phoneSpring = spring({ frame: frame - 240, fps, config: { damping: 18, stiffness: 110 } });
  const faceIdOverlaySpring = spring({ frame: frame - 540, fps, config: { damping: 16, stiffness: 150 } });
  const faceIdConfirmed = frame >= 615;
  const confirmSpring = spring({ frame: Math.max(0, frame - 615), fps, config: { damping: 18 } });

  return (
    <SceneBackdrop accent="emerald">
      <Sequence from={10}>
        <Audio src={staticFile("audio/scene4.mp3")} />
      </Sequence>

      <div
        style={{
          padding: "44px 72px",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 22,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <SceneEyebrow
            step="Act 3 · Countersign I-HITL Live"
            title="Mode B: OTP Exploit Defeated → Isolated iPhone Face ID Approval"
          />
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 15,
              color: COLORS.emerald,
              padding: "6px 14px",
              borderRadius: 10,
              border: `1px solid ${COLORS.emeraldBorder}`,
              backgroundColor: COLORS.emeraldSoft,
            }}
          >
            REAL IPHONE SECURE ENCLAVE · UV=1
          </div>
        </div>

        {/* Asymmetric 2-Column Live Stage: Mac Operator Dashboard + Floating iPhone 16 Pro */}
        <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1.65fr 0.62fr", gap: 32, minHeight: 0 }}>
          {/* Left: Mac Operator Dashboard */}
          <BrowserWindow
            url="https://countersign-ccd.eatwyg1gxyxbc.us-east-1.cs.amazonlightsail.com  ·  Mode B (Protected I-HITL)"
            style={{
              height: "100%",
              opacity: deskSpring,
              transform: `translateY(${interpolate(deskSpring, [0, 1], [20, 0])}px)`,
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
              }}
            >
              <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 10" }}>
                <Img
                  src={staticFile("captures/cap-mode-b-blocked.png")}
                  style={{ width: "100%", height: "100%", display: "block" }}
                />

                {/* Highlight 1: EXPLOIT DEFEATED */}
                <HighlightBox
                  leftPct={11.0}
                  topPct={72.0}
                  widthPct={44.8}
                  heightPct={10.8}
                  label="Email-OTP bypass cryptographically rejected"
                  color={COLORS.emerald}
                  delayFrames={130}
                  labelPosition="top"
                />

                {/* Highlight 2: Amber Check Your iPhone Card */}
                <HighlightBox
                  leftPct={56.8}
                  topPct={31.5}
                  widthPct={32.0}
                  heightPct={22.2}
                  label="Out-of-band SHA-256 intent pushed to phone"
                  color={COLORS.amber}
                  delayFrames={290}
                  labelPosition="bottom"
                />
              </div>
            </div>
          </BrowserWindow>

          {/* Right: Titanium iPhone 16 Pro Frame */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: phoneSpring,
              transform: `translateY(${interpolate(phoneSpring, [0, 1], [60, 0])}px)`,
            }}
          >
            <div
              style={{
                width: 420,
                height: 830,
                borderRadius: 54,
                border: "9px solid #27272a",
                boxShadow: "0 40px 90px rgba(0,0,0,0.75), inset 0 0 0 2px rgba(255,255,255,0.12)",
                backgroundColor: "#09090b",
                position: "relative",
                overflow: "hidden",
              }}
            >
              {/* Dynamic Island */}
              <div
                style={{
                  position: "absolute",
                  top: 12,
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: 112,
                  height: 28,
                  borderRadius: 999,
                  backgroundColor: "#000000",
                  zIndex: 10,
                }}
              />

              {/* Real Mobile /approve Capture */}
              <Img
                src={staticFile("captures/cap-mobile-approve.png")}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: "top center",
                  paddingTop: 28,
                  boxSizing: "border-box",
                }}
              />

              {/* Animated Face ID Biometric Verification Sheet */}
              {frame >= 540 && (
                <div
                  style={{
                    position: "absolute",
                    left: 20,
                    right: 20,
                    bottom: 24,
                    borderRadius: 24,
                    backgroundColor: "rgba(17, 17, 19, 0.96)",
                    border: `1.5px solid ${faceIdConfirmed ? COLORS.emerald : COLORS.amber}`,
                    padding: "20px 22px",
                    opacity: faceIdOverlaySpring,
                    transform: `translateY(${interpolate(faceIdOverlaySpring, [0, 1], [36, 0])}px)`,
                    boxShadow: "0 20px 50px rgba(0,0,0,0.8)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 14,
                        backgroundColor: faceIdConfirmed ? COLORS.emeraldSoft : COLORS.amberSoft,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        transform: `scale(${faceIdConfirmed ? interpolate(confirmSpring, [0, 1], [0.85, 1]) : 1})`,
                      }}
                    >
                      {faceIdConfirmed ? (
                        <CheckCircle2 size={26} color={COLORS.emerald} />
                      ) : (
                        <Fingerprint size={26} color={COLORS.amber} />
                      )}
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: 17,
                          fontWeight: 700,
                          color: faceIdConfirmed ? COLORS.emerald : COLORS.amber,
                        }}
                      >
                        {faceIdConfirmed ? "Face ID Verified (UV=1)" : "Authenticating Face ID..."}
                      </div>
                      <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.muted, marginTop: 3 }}>
                        {faceIdConfirmed
                          ? "P-256 signed · ihitl:v1:e2996ac0..."
                          : "Signing SHA-256 intent digest"}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </SceneBackdrop>
  );
};
