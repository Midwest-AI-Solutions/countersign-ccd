import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";

const geist = loadGeist("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const geistMono = loadGeistMono("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

export const FONT_SANS = geist.fontFamily;
export const FONT_MONO = geistMono.fontFamily;

export const COLORS = {
  bg: "#09090b",
  surface: "#111113",
  surfaceElevated: "#18181b",
  border: "rgba(255,255,255,0.10)",
  borderStrong: "rgba(255,255,255,0.18)",
  text: "#f4f4f5",
  muted: "#a1a1aa",
  subtle: "#71717a",
  emerald: "#10b981",
  emeraldSoft: "rgba(16,185,129,0.14)",
  emeraldBorder: "rgba(16,185,129,0.42)",
  rose: "#f43f5e",
  roseSoft: "rgba(244,63,94,0.14)",
  roseBorder: "rgba(244,63,94,0.45)",
  amber: "#f59e0b",
  amberSoft: "rgba(245,158,11,0.14)",
  amberBorder: "rgba(245,158,11,0.45)",
} as const;

export const SCENE_DURATIONS = {
  scene1: 675, // 22.5s (audio 21.35s)
  scene2: 740, // 24.7s (audio 23.45s)
  scene3: 840, // 28.0s (audio 26.70s)
  scene4: 845, // 28.2s (audio 26.90s)
  scene5: 860, // 28.7s (audio 27.27s)
  scene6: 525, // 17.5s (audio 15.38s)
} as const;

export const TRANSITION_FRAMES = 15;
export const TOTAL_FRAMES =
  SCENE_DURATIONS.scene1 +
  SCENE_DURATIONS.scene2 +
  SCENE_DURATIONS.scene3 +
  SCENE_DURATIONS.scene4 +
  SCENE_DURATIONS.scene5 +
  SCENE_DURATIONS.scene6 -
  TRANSITION_FRAMES * 5;
