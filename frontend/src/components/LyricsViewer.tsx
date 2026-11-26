"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Download,
  Copy,
  Check,
  Languages,
  Compass,
  Music,
  Guitar,
  Disc,
  Palette,
} from "lucide-react";
import { LyricLine, ScriptKey } from "@/types";
import { MusicTheme, ThemeId } from "@/lib/themes";

interface LyricsViewerProps {
  lyrics: LyricLine[];
  currentTime: number;
  onSeek: (seconds: number) => void;
  activeScript: ScriptKey;
  availableScripts: ScriptKey[];
  onScriptChange: (script: ScriptKey) => void;
  theme: MusicTheme;
  themes: MusicTheme[];
  onThemeChange: (id: ThemeId) => void;
  isKaraokeMode?: boolean;
}

const SCRIPT_LABELS: Record<ScriptKey, string> = {
  tanglish: "Tanglish",
  tamil: "தமிழ் (Tamil)",
  hinglish: "Hinglish",
  hindi: "हिन्दी (Hindi)",
  english: "English",
};

type TimelineItem =
  | { kind: "lyric"; id: string; start: number; end: number; text: string }
  | { kind: "instrumental"; id: string; start: number; end: number };

function buildTimelineItems(lyrics: LyricLine[]): TimelineItem[] {
  if (!lyrics || lyrics.length === 0) return [];
  const items: TimelineItem[] = [];

  if (lyrics[0].start > 1.5) {
    items.push({
      kind: "instrumental",
      id: "inst-intro",
      start: 0,
      end: lyrics[0].start,
    });
  }

  for (let i = 0; i < lyrics.length; i++) {
    const current = lyrics[i];
    const next = lyrics[i + 1];

    items.push({
      kind: "lyric",
      id: `lyric-${current.id ?? i}`,
      start: current.start,
      end: current.end,
      text: current.text,
    });

    if (next && next.start - current.end > 1.3) {
      items.push({
        kind: "instrumental",
        id: `inst-${i}`,
        start: current.end,
        end: next.start,
      });
    }
  }

  return items;
}

function findActiveTimelineIndex(items: TimelineItem[], currentTime: number): number {
  if (!items.length) return -1;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const next = items[i + 1];

    if (currentTime >= item.start && currentTime <= item.end) {
      return i;
    }

    if (next && currentTime > item.end && currentTime < next.start) {
      return i;
    }
  }

  if (currentTime < items[0].start) return 0;
  return items.length - 1;
}

interface KaraokeToken {
  text: string;
  isWord: boolean;
  startRatio: number;
  endRatio: number;
}

function buildKaraokeTokens(text: string): KaraokeToken[] {
  const parts = text.split(/(\s+)/);
  const weights = parts.map((tok) => (tok.trim() ? Math.max(1, tok.length) : 0));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;

  const result: KaraokeToken[] = [];
  let cursor = 0;
  for (let i = 0; i < parts.length; i++) {
    const w = weights[i];
    if (w === 0) {
      result.push({ text: parts[i], isWord: false, startRatio: 0, endRatio: 0 });
    } else {
      const startRatio = cursor / totalWeight;
      const endRatio = (cursor + w) / totalWeight;
      cursor += w;
      result.push({ text: parts[i], isWord: true, startRatio, endRatio });
    }
  }
  return result;
}

function KaraokeFillLine({
  text,
  progress,
  theme,
}: {
  text: string;
  progress: number;
  theme: MusicTheme;
}) {
  const tokens = buildKaraokeTokens(text);

  return (
    <span
      className="inline"
      style={{
        fontStyle: theme.animStyle === "silk-bloom" ? "italic" : "normal",
        letterSpacing: theme.animStyle === "amber-glow" ? "0.015em" : undefined,
      }}
    >
      {tokens.map((tok, idx) => {
        if (!tok.isWord) {
          return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
        }

        const wordProgress = Math.min(
          1,
          Math.max(
            0,
            (progress - tok.startRatio) / Math.max(0.0001, tok.endRatio - tok.startRatio)
          )
        );
        const pct = wordProgress * 100;
        const tipStart = Math.max(0, pct - 4);
        const softEdge = Math.min(100, pct + 8);
        const isCurrentlySung = wordProgress > 0 && wordProgress < 1;

        let wordTransform = "translateY(0px)";
        let extraClass = "";

        if (theme.animStyle === "sweep-pop") {
          wordTransform = isCurrentlySung ? "translateY(-2px) scale(1.03)" : "translateY(0px)";
        } else if (theme.animStyle === "silk-bloom") {
          wordTransform = wordProgress > 0 ? "translateY(-1px)" : "translateY(1px)";
        } else if (theme.animStyle === "amber-glow") {
          wordTransform = isCurrentlySung ? "scale(1.02)" : "scale(1)";
        } else if (theme.animStyle === "wave-glide") {
          extraClass = "word-wave-active";
        } else if (theme.animStyle === "ember-strike") {
          wordTransform = isCurrentlySung ? "translateY(-3px) scale(1.06)" : "translateY(0px)";
        }

        return (
          <span
            key={idx}
            className={`inline-block transition-transform duration-150 ${extraClass}`}
            style={{
              backgroundImage: `linear-gradient(90deg, ${theme.fillStart} 0%, ${
                theme.fillStart
              } ${tipStart.toFixed(2)}%, ${theme.fillTip} ${pct.toFixed(
                2
              )}%, ${theme.unfilledRgba} ${softEdge.toFixed(
                2
              )}%, ${theme.unfilledRgba} 100%)`,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              WebkitTextFillColor: "transparent",
              transform: theme.animStyle === "wave-glide" ? undefined : wordTransform,
              animationDelay:
                theme.animStyle === "wave-glide" ? `${(idx % 6) * 90}ms` : undefined,
            }}
          >
            {tok.text}
          </span>
        );
      })}
    </span>
  );
}

function InstrumentalBreakRow({
  isActive,
  theme,
}: {
  isActive: boolean;
  theme: MusicTheme;
}) {
  return (
    <div
      className={`flex items-center gap-4 py-2 transition-all duration-500 ${
        isActive ? "opacity-100 scale-[1.06]" : "opacity-35 scale-100"
      }`}
    >
      <div
        className="flex items-center gap-2.5"
        style={{
          filter: isActive ? `drop-shadow(0 0 14px ${theme.glowPrimaryRgba})` : undefined,
        }}
      >
        <Guitar
          className={`h-6 w-6 ${isActive ? "inst-float" : "text-neutral-400"}`}
          style={{ color: isActive ? theme.accentSecondary : undefined }}
        />
        <Music
          className={`h-5 w-5 ${isActive ? "inst-float [animation-delay:250ms]" : "text-neutral-400"}`}
          style={{ color: isActive ? theme.accentPrimary : undefined }}
        />
        <Disc
          className={`h-5 w-5 ${isActive ? "animate-spin" : "text-neutral-400"}`}
          style={{ color: isActive ? theme.fillStart : undefined }}
        />
      </div>

      <div className="flex items-end gap-1.5 h-6">
        {[0.45, 0.9, 0.65, 1, 0.55, 0.85, 0.5, 0.95, 0.6, 0.8].map((h, i) => (
          <span
            key={i}
            className="w-1 rounded-full origin-bottom transition-colors"
            style={{
              height: `${h * 100}%`,
              background: isActive
                ? `linear-gradient(to top, ${theme.accentPrimary}, ${theme.accentSecondary}, #ffffff)`
                : "rgba(255,255,255,0.22)",
              animation: isActive
                ? `eqDance ${0.42 + (i % 4) * 0.12}s ease-in-out ${i * 0.06}s infinite`
                : "none",
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default function LyricsViewer({
  lyrics,
  currentTime,
  onSeek,
  activeScript,
  availableScripts,
  onScriptChange,
  theme,
  themes,
  onThemeChange,
  isKaraokeMode = false,
}: LyricsViewerProps) {
  const [copied, setCopied] = useState<boolean>(false);
  const [userIsScrolling, setUserIsScrolling] = useState<boolean>(false);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);

  const timelineItems = buildTimelineItems(lyrics);
  const activeIndex = findActiveTimelineIndex(timelineItems, currentTime);

  useEffect(() => {
    if (userIsScrolling || activeIndex === -1) return;
    const container = containerRef.current;
    const targetEl = activeLineRef.current;
    if (container && targetEl) {
      const containerMid = container.clientHeight / 2;
      const targetMid = targetEl.offsetTop + targetEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetMid - containerMid),
        behavior: "smooth",
      });
    }
  }, [activeIndex, userIsScrolling]);

  const handleManualUserScroll = () => {
    setUserIsScrolling(true);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      setUserIsScrolling(false);
    }, 3500);
  };

  const resumeAutoScroll = () => {
    setUserIsScrolling(false);
    const container = containerRef.current;
    const targetEl = activeLineRef.current;
    if (container && targetEl) {
      const containerMid = container.clientHeight / 2;
      const targetMid = targetEl.offsetTop + targetEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetMid - containerMid),
        behavior: "smooth",
      });
    }
  };

  const handleCopy = () => {
    const text = lyrics.map((l) => l.text).join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportLRC = () => {
    const lrcLines = lyrics.map((line) => {
      const mins = Math.floor(line.start / 60);
      const secs = (line.start % 60).toFixed(2);
      const timestamp = `[${mins.toString().padStart(2, "0")}:${secs.padStart(5, "0")}]`;
      return `${timestamp} ${line.text}`;
    });

    const blob = new Blob([lrcLines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lyrics_${activeScript}.lrc`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!lyrics || lyrics.length === 0) {
    return (
      <div className="flex h-[580px] lg:h-[620px] w-full flex-col items-center justify-center rounded-3xl border border-white/10 bg-neutral-900/30 p-8 text-center backdrop-blur-xl">
        <Sparkles className="h-10 w-10 text-neutral-600 animate-pulse mb-3" />
        <h4 className="text-lg font-medium text-neutral-300">No synchronized lyrics found</h4>
        <p className="mt-1 text-sm text-neutral-500 max-w-sm">
          Could not extract vocal lyrics from this audio track.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col rounded-3xl border bg-black/55 backdrop-blur-2xl transition-all duration-500 shadow-2xl overflow-hidden ${
        isKaraokeMode ? "h-full" : "h-[580px] lg:h-[620px]"
      }`}
      style={{
        borderColor: theme.panelBorderRgba,
        boxShadow: `0 0 calc(24px + var(--beat-energy, 0) * 52px) ${theme.glowPrimaryRgba.replace(
          /[\d.]+\)$/,
          "0.18)"
        )}`,
      }}
    >
      {/* Top Bar: Script Tabs + 5-Theme Selector (+ Copy/Export in non-expand mode) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 bg-white/[0.02]">
        <div className="flex flex-wrap items-center gap-2">
          {/* Script Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-neutral-900/90 border border-neutral-800">
            <Languages className="h-3.5 w-3.5 ml-1.5 mr-0.5" style={{ color: theme.accentPrimary }} />
            {availableScripts.map((script) => (
              <button
                key={script}
                type="button"
                onClick={() => onScriptChange(script)}
                className={`px-2.5 py-1 rounded-xl text-xs font-medium transition-all ${
                  activeScript === script
                    ? `bg-gradient-to-r ${theme.badgeClass} text-white shadow-md`
                    : "text-neutral-400 hover:text-neutral-200"
                }`}
              >
                {SCRIPT_LABELS[script] || script}
              </button>
            ))}
          </div>

          {/* 5-Theme Switcher Pill */}
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-neutral-900/90 border border-neutral-800 overflow-x-auto">
            <Palette className="h-3.5 w-3.5 ml-1.5 mr-0.5 shrink-0" style={{ color: theme.accentSecondary }} />
            {themes.map((t) => {
              const selected = t.id === theme.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onThemeChange(t.id)}
                  title={`${t.name} (${t.tagline})`}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium whitespace-nowrap transition-all ${
                    selected
                      ? `bg-gradient-to-r ${t.badgeClass} text-white shadow-md`
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: t.accentPrimary }}
                  />
                  <span>{t.name.split(" ")[1] || t.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {!isKaraokeMode && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-800 bg-neutral-900/60 text-xs text-neutral-300 hover:text-white hover:border-neutral-700 transition-colors"
              title="Copy lyrics"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
            </button>

            <button
              type="button"
              onClick={handleExportLRC}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-800 bg-neutral-900/60 text-xs text-neutral-300 hover:text-white hover:border-neutral-700 transition-colors"
              title="Export LRC file"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export LRC</span>
            </button>
          </div>
        )}
      </div>

      {/* Lyrics Viewport */}
      <div className="relative flex-1 overflow-hidden">
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 z-10 h-20"
          style={{
            background: `linear-gradient(to bottom, ${theme.bgBase}, transparent)`,
          }}
        />

        <div
          ref={containerRef}
          onWheel={handleManualUserScroll}
          onTouchMove={handleManualUserScroll}
          className="lyrics-scroll-container relative h-full overflow-y-auto px-8 sm:px-12 py-[42%] space-y-6 select-none"
          style={{ fontFamily: theme.fontFamily }}
        >
          {timelineItems.map((item, idx) => {
            const isActive = idx === activeIndex;
            const distance = activeIndex !== -1 ? Math.abs(idx - activeIndex) : 0;
            const isPast = activeIndex !== -1 && idx < activeIndex;

            if (item.kind === "instrumental") {
              return (
                <div
                  key={item.id}
                  ref={isActive ? activeLineRef : null}
                  onClick={() => onSeek(item.start)}
                  className={`cursor-pointer origin-left transition-all duration-300 ${
                    isActive
                      ? "opacity-100"
                      : distance <= 1
                      ? "opacity-55 hover:opacity-90"
                      : "opacity-25 blur-[0.4px] hover:blur-none hover:opacity-75"
                  }`}
                >
                  <InstrumentalBreakRow isActive={isActive} theme={theme} />
                </div>
              );
            }

            const lineDuration = Math.max(0.15, item.end - item.start);
            const lineProgress = isActive
              ? Math.min(1, Math.max(0, (currentTime - item.start) / lineDuration))
              : 0;

            return (
              <div
                key={item.id}
                ref={isActive ? activeLineRef : null}
                onClick={() => onSeek(item.start)}
                className={`cursor-pointer transition-transform duration-300 ease-out origin-left py-1 ${
                  isActive
                    ? theme.activeScaleClass
                    : distance <= 1
                    ? "scale-100 opacity-55 hover:opacity-90"
                    : "scale-[0.98] opacity-30 blur-[0.4px] hover:blur-none hover:opacity-80"
                }`}
              >
                <p
                  className={`font-bold leading-snug tracking-tight transition-[font-size,color,filter] duration-300 ${
                    isActive
                      ? "text-2xl sm:text-3xl md:text-4xl"
                      : isPast
                      ? `text-xl sm:text-2xl md:text-3xl ${theme.pastTextClass}`
                      : `text-xl sm:text-2xl md:text-3xl ${theme.upcomingTextClass}`
                  }`}
                  style={isActive ? { filter: theme.activeDropShadow } : undefined}
                >
                  {isActive ? (
                    <KaraokeFillLine
                      text={item.text}
                      progress={lineProgress}
                      theme={theme}
                    />
                  ) : (
                    item.text
                  )}
                </p>
              </div>
            );
          })}
        </div>

        <div
          className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 h-24"
          style={{
            background: `linear-gradient(to top, ${theme.bgBase}, transparent)`,
          }}
        />

        {userIsScrolling && activeIndex !== -1 && (
          <button
            type="button"
            onClick={resumeAutoScroll}
            className={`absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-white/25 bg-gradient-to-r ${theme.badgeClass} px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-md transition-all hover:scale-105 active:scale-95`}
          >
            <Compass className="h-4 w-4" />
            <span>Center Active Lyric</span>
          </button>
        )}
      </div>
    </div>
  );
}
