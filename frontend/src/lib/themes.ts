export type ThemeId = "neon" | "melody" | "retro" | "ocean" | "fire";

export type LyricAnimStyle =
  | "sweep-pop"
  | "silk-bloom"
  | "amber-glow"
  | "wave-glide"
  | "ember-strike";

export interface MusicTheme {
  id: ThemeId;
  name: string;
  tagline: string;
  fontFamily: string;
  animStyle: LyricAnimStyle;
  // Colors & Gradients
  bgBase: string;
  accentPrimary: string;
  accentSecondary: string;
  glowPrimaryRgba: string;
  glowSecondaryRgba: string;
  panelBorderRgba: string;
  // Active Lyric Sweep Gradient Stops
  fillStart: string;
  fillTip: string;
  unfilledRgba: string;
  activeDropShadow: string;
  activeScaleClass: string;
  // Inactive text styling
  pastTextClass: string;
  upcomingTextClass: string;
  // CD & Spectrum Colors
  hueStart: number;
  hueSpan: number;
  cdRimRgba: string;
  cdWedgeRgba1: string;
  cdWedgeRgba2: string;
  scrubberGradient: string;
  badgeClass: string;
}

export const THEMES: Record<ThemeId, MusicTheme> = {
  neon: {
    id: "neon",
    name: "Midnight Neon",
    tagline: "Mass • Beats • Rap",
    fontFamily: "var(--font-neon), sans-serif",
    animStyle: "sweep-pop",
    bgBase: "#05050b",
    accentPrimary: "#a855f7",
    accentSecondary: "#22d3ee",
    glowPrimaryRgba: "rgba(168, 85, 247, 0.55)",
    glowSecondaryRgba: "rgba(34, 211, 238, 0.42)",
    panelBorderRgba: "rgba(168, 85, 247, 0.25)",
    fillStart: "#ffffff",
    fillTip: "#67e8f9",
    unfilledRgba: "rgba(255, 255, 255, 0.26)",
    activeDropShadow: "drop-shadow(0 0 22px rgba(168, 85, 247, 0.55))",
    activeScaleClass: "scale-[1.06]",
    pastTextClass: "text-purple-100/45",
    upcomingTextClass: "text-white/70",
    hueStart: 270,
    hueSpan: 80,
    cdRimRgba: "rgba(168, 85, 247, 0.5)",
    cdWedgeRgba1: "rgba(168, 85, 247, 0.78)",
    cdWedgeRgba2: "rgba(34, 211, 238, 0.65)",
    scrubberGradient: "from-purple-500 via-pink-500 to-cyan-300",
    badgeClass: "from-purple-600 to-pink-600",
  },
  melody: {
    id: "melody",
    name: "Velvet Melody",
    tagline: "Romantic • Soft • Love",
    fontFamily: "var(--font-melody), Georgia, serif",
    animStyle: "silk-bloom",
    bgBase: "#0b0509",
    accentPrimary: "#f472b6",
    accentSecondary: "#fde68a",
    glowPrimaryRgba: "rgba(244, 114, 182, 0.48)",
    glowSecondaryRgba: "rgba(253, 230, 138, 0.34)",
    panelBorderRgba: "rgba(244, 114, 182, 0.24)",
    fillStart: "#fff7ed",
    fillTip: "#fda4af",
    unfilledRgba: "rgba(255, 228, 230, 0.24)",
    activeDropShadow: "drop-shadow(0 0 24px rgba(244, 114, 182, 0.5))",
    activeScaleClass: "scale-[1.05]",
    pastTextClass: "text-rose-100/45",
    upcomingTextClass: "text-rose-50/70",
    hueStart: 325,
    hueSpan: 55,
    cdRimRgba: "rgba(244, 114, 182, 0.5)",
    cdWedgeRgba1: "rgba(244, 114, 182, 0.75)",
    cdWedgeRgba2: "rgba(253, 230, 138, 0.55)",
    scrubberGradient: "from-rose-400 via-pink-300 to-amber-200",
    badgeClass: "from-rose-500 to-amber-500",
  },
  retro: {
    id: "retro",
    name: "Golden Retro",
    tagline: "Classic • Vintage • Soul",
    fontFamily: "var(--font-retro), Georgia, serif",
    animStyle: "amber-glow",
    bgBase: "#0b0804",
    accentPrimary: "#f59e0b",
    accentSecondary: "#fb7185",
    glowPrimaryRgba: "rgba(245, 158, 11, 0.5)",
    glowSecondaryRgba: "rgba(234, 88, 12, 0.38)",
    panelBorderRgba: "rgba(245, 158, 11, 0.26)",
    fillStart: "#fef9c3",
    fillTip: "#fbbf24",
    unfilledRgba: "rgba(254, 243, 199, 0.24)",
    activeDropShadow: "drop-shadow(0 0 24px rgba(245, 158, 11, 0.55))",
    activeScaleClass: "scale-[1.05]",
    pastTextClass: "text-amber-100/45",
    upcomingTextClass: "text-amber-50/70",
    hueStart: 22,
    hueSpan: 36,
    cdRimRgba: "rgba(245, 158, 11, 0.55)",
    cdWedgeRgba1: "rgba(245, 158, 11, 0.78)",
    cdWedgeRgba2: "rgba(254, 240, 138, 0.6)",
    scrubberGradient: "from-orange-500 via-amber-400 to-yellow-200",
    badgeClass: "from-amber-600 to-orange-600",
  },
  ocean: {
    id: "ocean",
    name: "Ocean Breeze",
    tagline: "Chill • Lo-Fi • Night",
    fontFamily: "var(--font-ocean), sans-serif",
    animStyle: "wave-glide",
    bgBase: "#030911",
    accentPrimary: "#38bdf8",
    accentSecondary: "#2dd4bf",
    glowPrimaryRgba: "rgba(56, 189, 248, 0.48)",
    glowSecondaryRgba: "rgba(45, 212, 191, 0.38)",
    panelBorderRgba: "rgba(56, 189, 248, 0.25)",
    fillStart: "#f0f9ff",
    fillTip: "#5eead4",
    unfilledRgba: "rgba(224, 242, 254, 0.24)",
    activeDropShadow: "drop-shadow(0 0 22px rgba(56, 189, 248, 0.52))",
    activeScaleClass: "scale-[1.05]",
    pastTextClass: "text-sky-100/45",
    upcomingTextClass: "text-sky-50/70",
    hueStart: 175,
    hueSpan: 45,
    cdRimRgba: "rgba(56, 189, 248, 0.5)",
    cdWedgeRgba1: "rgba(56, 189, 248, 0.75)",
    cdWedgeRgba2: "rgba(45, 212, 191, 0.62)",
    scrubberGradient: "from-cyan-500 via-teal-400 to-sky-200",
    badgeClass: "from-sky-500 to-teal-500",
  },
  fire: {
    id: "fire",
    name: "Crimson Fire",
    tagline: "Energy • Gym • BGM",
    fontFamily: "var(--font-fire), sans-serif",
    animStyle: "ember-strike",
    bgBase: "#0a0405",
    accentPrimary: "#ef4444",
    accentSecondary: "#f97316",
    glowPrimaryRgba: "rgba(239, 68, 68, 0.58)",
    glowSecondaryRgba: "rgba(249, 115, 22, 0.45)",
    panelBorderRgba: "rgba(239, 68, 68, 0.28)",
    fillStart: "#ffffff",
    fillTip: "#fde047",
    unfilledRgba: "rgba(254, 226, 226, 0.25)",
    activeDropShadow: "drop-shadow(0 0 24px rgba(239, 68, 68, 0.62))",
    activeScaleClass: "scale-[1.08]",
    pastTextClass: "text-red-100/45",
    upcomingTextClass: "text-orange-50/70",
    hueStart: 0,
    hueSpan: 48,
    cdRimRgba: "rgba(239, 68, 68, 0.55)",
    cdWedgeRgba1: "rgba(239, 68, 68, 0.8)",
    cdWedgeRgba2: "rgba(250, 204, 21, 0.65)",
    scrubberGradient: "from-red-600 via-orange-500 to-yellow-300",
    badgeClass: "from-red-600 to-orange-500",
  },
};

export const THEME_LIST: MusicTheme[] = [
  THEMES.neon,
  THEMES.melody,
  THEMES.retro,
  THEMES.ocean,
  THEMES.fire,
];
