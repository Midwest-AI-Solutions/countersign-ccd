import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_MONO, FONT_SANS } from "../theme";

export const SceneBackdrop: React.FC<{
  children: React.ReactNode;
  accent?: "emerald" | "rose" | "amber";
}> = ({ children, accent = "emerald" }) => {
  const glowColor =
    accent === "rose"
      ? "rgba(244,63,94,0.08)"
      : accent === "amber"
        ? "rgba(245,158,11,0.08)"
        : "rgba(16,185,129,0.08)";

  return (
    <div
      style={{
        width: 1920,
        height: 1080,
        backgroundColor: COLORS.bg,
        color: COLORS.text,
        fontFamily: FONT_SANS,
        position: "relative",
        overflow: "hidden",
        backgroundImage: `radial-gradient(900px 520px at 18% 0%, ${glowColor}, transparent 70%), linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)`,
        backgroundSize: "100% 100%, 64px 64px, 64px 64px",
      }}
    >
      {children}
    </div>
  );
};

export const SceneEyebrow: React.FC<{
  step: string;
  title: string;
  accent?: "emerald" | "rose" | "amber";
}> = ({ step, title, accent = "emerald" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 200 } });
  const opacity = interpolate(s, [0, 1], [0, 1]);
  const translateY = interpolate(s, [0, 1], [-14, 0]);

  const color =
    accent === "rose" ? COLORS.rose : accent === "amber" ? COLORS.amber : COLORS.emerald;
  const bg =
    accent === "rose"
      ? COLORS.roseSoft
      : accent === "amber"
        ? COLORS.amberSoft
        : COLORS.emeraldSoft;
  const border =
    accent === "rose"
      ? COLORS.roseBorder
      : accent === "amber"
        ? COLORS.amberBorder
        : COLORS.emeraldBorder;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        opacity,
        transform: `translateY(${translateY}px)`,
      }}
    >
      <span
        style={{
          fontFamily: FONT_MONO,
          fontSize: 16,
          fontWeight: 600,
          color,
          backgroundColor: bg,
          border: `1px solid ${border}`,
          borderRadius: 999,
          padding: "6px 16px",
          letterSpacing: "0.04em",
          textTransform: "uppercase",
        }}
      >
        {step}
      </span>
      <span style={{ fontSize: 22, fontWeight: 500, color: COLORS.muted }}>{title}</span>
    </div>
  );
};

export const BrowserWindow: React.FC<{
  url: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ url, children, style }) => {
  return (
    <div
      style={{
        borderRadius: 20,
        border: `1px solid ${COLORS.borderStrong}`,
        backgroundColor: "#0c0c0e",
        overflow: "hidden",
        boxShadow: "0 40px 90px rgba(0,0,0,0.65)",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    >
      <div
        style={{
          height: 44,
          backgroundColor: "#141417",
          borderBottom: `1px solid ${COLORS.border}`,
          display: "flex",
          alignItems: "center",
          padding: "0 18px",
          gap: 14,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ width: 11, height: 11, borderRadius: 999, backgroundColor: "#3f3f46" }} />
          <span style={{ width: 11, height: 11, borderRadius: 999, backgroundColor: "#3f3f46" }} />
          <span style={{ width: 11, height: 11, borderRadius: 999, backgroundColor: "#3f3f46" }} />
        </div>
        <div
          style={{
            flex: 1,
            height: 26,
            borderRadius: 8,
            backgroundColor: "#09090b",
            border: `1px solid ${COLORS.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT_MONO,
            fontSize: 13,
            color: COLORS.muted,
            padding: "0 12px",
          }}
        >
          {url}
        </div>
      </div>
      <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>{children}</div>
    </div>
  );
};

export const HighlightBox: React.FC<{
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  label: string;
  color: string;
  delayFrames: number;
  labelPosition?: "top" | "bottom";
}> = ({
  leftPct,
  topPct,
  widthPct,
  heightPct,
  label,
  color,
  delayFrames,
  labelPosition = "top",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = Math.max(0, frame - delayFrames);
  const progress = spring({ frame: local, fps, config: { damping: 18, stiffness: 160 } });
  const opacity = frame < delayFrames ? 0 : interpolate(progress, [0, 1], [0, 1]);
  const scale = interpolate(progress, [0, 1], [1.06, 1]);

  return (
    <div
      style={{
        position: "absolute",
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: `${widthPct}%`,
        height: `${heightPct}%`,
        border: `3px solid ${color}`,
        borderRadius: 14,
        backgroundColor: `${color}18`,
        opacity,
        transform: `scale(${scale})`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          ...(labelPosition === "top" ? { bottom: "calc(100% + 10px)" } : { top: "calc(100% + 10px)" }),
          backgroundColor: color,
          color: "#09090b",
          fontFamily: FONT_MONO,
          fontSize: 15,
          fontWeight: 700,
          padding: "5px 12px",
          borderRadius: 8,
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </div>
    </div>
  );
};
