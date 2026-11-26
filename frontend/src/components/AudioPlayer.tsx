"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Volume1,
  Repeat,
  Sparkles,
  ImagePlus,
  Disc3,
  Maximize,
  Minimize,
  X,
} from "lucide-react";
import { MusicTheme } from "@/lib/themes";

interface AudioPlayerProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  studioContainerRef?: React.RefObject<HTMLDivElement | null>;
  songId?: string;
  theme: MusicTheme;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onPlayPause: () => void;
  onSeek: (seconds: number) => void;
  title?: string;
  artist?: string;
  isKaraokeMode?: boolean;
  onToggleKaraokeMode?: () => void;
}

interface AudioNodeBundle {
  ctx: AudioContext;
  analyser: AnalyserNode;
}

const audioAnalyserMap = new WeakMap<HTMLAudioElement, AudioNodeBundle>();

function getOrCreateAnalyser(audioEl: HTMLAudioElement): AudioNodeBundle | null {
  const existing = audioAnalyserMap.get(audioEl);
  if (existing) return existing;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(audioEl);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    source.connect(analyser);
    analyser.connect(ctx.destination);

    const bundle = { ctx, analyser };
    audioAnalyserMap.set(audioEl, bundle);
    return bundle;
  } catch (err) {
    console.warn("Web Audio Analyser unavailable:", err);
    return null;
  }
}

export default function AudioPlayer({
  audioRef,
  studioContainerRef,
  songId = "default",
  theme,
  isPlaying,
  currentTime,
  duration,
  onPlayPause,
  onSeek,
  title = "Now Playing",
  artist = "Vocals Track",
  isKaraokeMode = false,
  onToggleKaraokeMode,
}: AudioPlayerProps) {
  const [volume, setVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState<number>(0);
  const [isDraggingScrubber, setIsDraggingScrubber] = useState<boolean>(false);
  const [coverImage, setCoverImage] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(`musicbuddy_cover_${songId}`) || null;
    } catch {
      return null;
    }
  });
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(false);

  const progressBarRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const discContainerRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted, audioRef]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioRef]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping, audioRef]);

  // Real-time circular audio beat spectrum + theme-reactive screen glow driver
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;

    let rafId = 0;
    let analyserBundle: AudioNodeBundle | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;

    if (audioRef.current && isPlaying) {
      analyserBundle = getOrCreateAnalyser(audioRef.current);
      if (analyserBundle) {
        if (analyserBundle.ctx.state === "suspended") {
          analyserBundle.ctx.resume().catch(() => {});
        }
        freqData = new Uint8Array(
          new ArrayBuffer(analyserBundle.analyser.frequencyBinCount)
        );
      }
    }

    const drawFrame = (timeMs: number) => {
      const size = 380;
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
      }

      ctx2d.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = 134;
      const barCount = 72;

      let bassEnergy = 0;
      if (isPlaying && analyserBundle && freqData) {
        analyserBundle.analyser.getByteFrequencyData(freqData);
        let bassSum = 0;
        for (let b = 0; b < 8; b++) {
          bassSum += freqData[b] || 0;
        }
        bassEnergy = bassSum / (8 * 255);
      } else if (isPlaying) {
        bassEnergy = 0.28 + 0.16 * Math.sin(timeMs / 180);
      }

      // Drive whole-screen beat glow via CSS custom property (zero React re-renders!)
      if (studioContainerRef?.current) {
        studioContainerRef.current.style.setProperty(
          "--beat-energy",
          (isPlaying ? bassEnergy : 0).toFixed(3)
        );
      }

      const scale = isPlaying ? 1 + bassEnergy * 0.065 : 1;
      if (discContainerRef.current) {
        discContainerRef.current.style.transform = `scale(${scale.toFixed(4)})`;
      }
      if (haloRef.current) {
        haloRef.current.style.opacity = isPlaying
          ? (0.35 + bassEnergy * 0.55).toFixed(3)
          : "0.18";
        haloRef.current.style.transform = `scale(${(1 + bassEnergy * 0.2).toFixed(4)})`;
      }

      for (let i = 0; i < barCount; i++) {
        const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        let magnitude = 0.08;

        if (isPlaying && freqData) {
          const binIdx = Math.floor((i / barCount) * (freqData.length * 0.65));
          const val = (freqData[binIdx] || 0) / 255;
          magnitude = 0.1 + val * 0.9;
        } else if (isPlaying) {
          magnitude =
            0.2 +
            0.35 * Math.abs(Math.sin(timeMs / 240 + i * 0.35)) +
            0.15 * Math.cos(timeMs / 130 - i * 0.2);
        } else {
          magnitude = 0.06;
        }

        const barLen = 6 + magnitude * 38;
        const r1 = baseRadius + 4;
        const r2 = r1 + barLen;

        const x1 = cx + Math.cos(angle) * r1;
        const y1 = cy + Math.sin(angle) * r1;
        const x2 = cx + Math.cos(angle) * r2;
        const y2 = cy + Math.sin(angle) * r2;

        const hue = (theme.hueStart + (i / barCount) * theme.hueSpan) % 360;
        const alpha = isPlaying ? 0.45 + magnitude * 0.55 : 0.2;

        ctx2d.beginPath();
        ctx2d.moveTo(x1, y1);
        ctx2d.lineTo(x2, y2);
        ctx2d.strokeStyle = `hsla(${hue}, 92%, 66%, ${alpha.toFixed(2)})`;
        ctx2d.lineWidth = 3;
        ctx2d.lineCap = "round";
        ctx2d.stroke();
      }

      ctx2d.beginPath();
      ctx2d.arc(cx, cy, baseRadius + 1, 0, Math.PI * 2);
      ctx2d.strokeStyle = isPlaying ? theme.cdRimRgba : "rgba(255, 255, 255, 0.08)";
      ctx2d.lineWidth = 1.5;
      ctx2d.stroke();

      if (isPlaying) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      if (!isPlaying && studioContainerRef?.current) {
        studioContainerRef.current.style.setProperty("--beat-energy", "0");
      }
    };
  }, [isPlaying, audioRef, studioContainerRef, theme]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        onPlayPause();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        onSeek(Math.max(0, currentTime - 5));
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        onSeek(Math.min(duration, currentTime + 5));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentTime, duration, onPlayPause, onSeek]);

  const handleCoverImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (dataUrl) {
        setCoverImage(dataUrl);
        try {
          localStorage.setItem(`musicbuddy_cover_${songId}`, dataUrl);
        } catch {}
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearCover = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCoverImage(null);
    try {
      localStorage.removeItem(`musicbuddy_cover_${songId}`);
    } catch {}
  };

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        if (!isKaraokeMode && onToggleKaraokeMode) {
          onToggleKaraokeMode();
        }
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.warn("Fullscreen request skipped:", err);
    }
  };

  const formatTime = (seconds: number): string => {
    if (isNaN(seconds) || seconds < 0) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleProgressBarMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || duration <= 0) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPosition(pos * 100);
    setHoverTime(pos * duration);
    if (isDraggingScrubber) {
      onSeek(pos * duration);
    }
  };

  const handleProgressBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || duration <= 0) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(pos * duration);
  };

  const progressPercentage = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`relative flex flex-col justify-between rounded-3xl border bg-black/55 p-6 backdrop-blur-2xl shadow-2xl overflow-hidden transition-colors duration-500 ${
        isKaraokeMode ? "h-full" : "h-[580px] lg:h-[620px]"
      }`}
      style={{
        borderColor: theme.panelBorderRgba,
        boxShadow: `0 0 calc(28px + var(--beat-energy, 0) * 55px) ${theme.glowPrimaryRgba.replace(
          /[\d.]+\)$/,
          "0.2)"
        )}`,
      }}
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={handleCoverImageUpload}
        className="hidden"
      />

      {/* Top Studio Controls */}
      <div className="flex items-center justify-between gap-2 z-10">
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-xs font-medium text-neutral-300 hover:text-white transition-all"
          title="Upload image for CD center"
        >
          <ImagePlus className="h-3.5 w-3.5" style={{ color: theme.accentSecondary }} />
          <span>{coverImage ? "Change CD Photo" : "Add CD Photo"}</span>
        </button>

        <div className="flex items-center gap-1.5">
          {onToggleKaraokeMode && (
            <button
              type="button"
              onClick={onToggleKaraokeMode}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                isKaraokeMode
                  ? `bg-gradient-to-r ${theme.badgeClass} text-white border-transparent shadow-lg`
                  : "border-white/10 bg-white/[0.04] text-neutral-300 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isKaraokeMode ? "Exit Studio" : "Reel Studio"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleBrowserFullscreen}
            className="p-2 rounded-xl border border-white/10 bg-white/[0.04] text-neutral-300 hover:text-white hover:bg-white/[0.1] transition-all"
            title={isBrowserFullscreen ? "Exit Browser Fullscreen" : "Browser Fullscreen"}
          >
            {isBrowserFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Center Stage: Beat-Reactive Spectrum Ring + Clearly Spinning CD + Static Center Image */}
      <div className="relative flex-1 flex flex-col items-center justify-center my-1">
        <div
          ref={haloRef}
          className="pointer-events-none absolute h-80 w-80 rounded-full blur-3xl transition-opacity duration-200"
          style={{
            opacity: 0.22,
            background: `radial-gradient(circle, ${theme.glowPrimaryRgba} 0%, ${theme.glowSecondaryRgba} 50%, transparent 74%)`,
          }}
        />

        <canvas
          ref={spectrumCanvasRef}
          className="pointer-events-none absolute h-[340px] w-[340px] sm:h-[365px] sm:w-[365px]"
        />

        <div
          ref={discContainerRef}
          onClick={() => imageInputRef.current?.click()}
          className="group relative flex h-60 w-60 sm:h-64 sm:w-64 items-center justify-center cursor-pointer transition-transform duration-75"
          title="Click to place or change image in CD center"
        >
          <div
            className="cd-spin-disc absolute inset-0 rounded-full shadow-[0_0_55px_rgba(0,0,0,0.9)] border overflow-hidden"
            style={{
              borderColor: theme.cdRimRgba,
              animationPlayState: isPlaying ? "running" : "paused",
              background: `
                radial-gradient(circle at center,
                  rgba(255,255,255,0.28) 27%,
                  rgba(16,16,24,0.96) 28%,
                  rgba(28,28,42,0.98) 42%,
                  rgba(11,11,17,0.99) 56%,
                  rgba(32,32,48,0.96) 72%,
                  rgba(12,12,18,0.99) 88%,
                  ${theme.cdRimRgba} 100%
                )
              `,
            }}
          >
            <div
              className="absolute inset-2 rounded-full opacity-55"
              style={{
                backgroundImage:
                  "repeating-radial-gradient(circle at center, transparent 0px, transparent 3px, rgba(255,255,255,0.1) 4px)",
              }}
            />

            <div
              className="absolute inset-0 rounded-full opacity-80 mix-blend-screen"
              style={{
                background: `conic-gradient(from 0deg, rgba(255,255,255,0.45) 0deg, ${theme.cdWedgeRgba1} 30deg, transparent 72deg, transparent 175deg, ${theme.cdWedgeRgba2} 205deg, rgba(255,255,255,0.35) 240deg, transparent 280deg, transparent 360deg)`,
              }}
            />

            <div className="absolute top-3 left-1/2 -translate-x-1/2 h-2 w-8 rounded-full bg-white/65 blur-[0.5px]" />
            <div
              className="absolute bottom-3 left-1/2 -translate-x-1/2 h-2 w-8 rounded-full blur-[0.5px]"
              style={{ backgroundColor: theme.accentSecondary }}
            />
            <div
              className="absolute left-4 top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: theme.accentSecondary,
                boxShadow: `0 0 10px ${theme.accentSecondary}`,
              }}
            />
            <div
              className="absolute right-4 top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: theme.accentPrimary,
                boxShadow: `0 0 10px ${theme.accentPrimary}`,
              }}
            />
          </div>

          {/* Center Artwork Circle */}
          <div
            className={`relative z-10 flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border-4 border-[#13141d] bg-gradient-to-tr ${theme.badgeClass} shadow-2xl overflow-hidden`}
          >
            {coverImage ? (
              <>
                <img
                  src={coverImage}
                  alt={title}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={handleClearCover}
                  className="absolute top-1.5 right-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                  title="Remove CD image"
                >
                  <X className="h-3 w-3" />
                </button>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center text-white/90 text-center px-2">
                <Disc3 className="h-7 w-7 mb-1 opacity-90" />
                <span className="text-[10px] font-medium opacity-85 leading-tight">
                  Add Photo
                </span>
              </div>
            )}

            <div className="pointer-events-none absolute h-4 w-4 rounded-full bg-[#07080d]/85 border border-white/30 shadow-inner" />
          </div>
        </div>
      </div>

      {/* Bottom Info, Live Running Timer Scrubber & Controls */}
      <div className="z-10 space-y-4">
        <div className="text-center px-2" style={{ fontFamily: theme.fontFamily }}>
          <h3 className="text-lg font-bold text-white truncate">{title}</h3>
          <p className="text-xs text-neutral-400 truncate mt-0.5">{artist}</p>
        </div>

        <div className="space-y-1.5">
          <div
            ref={progressBarRef}
            onMouseMove={handleProgressBarMouseMove}
            onMouseEnter={() => setHoverTime(currentTime)}
            onMouseLeave={() => {
              setHoverTime(null);
              setIsDraggingScrubber(false);
            }}
            onMouseDown={() => setIsDraggingScrubber(true)}
            onMouseUp={() => setIsDraggingScrubber(false)}
            onClick={handleProgressBarClick}
            className="group relative h-2 w-full cursor-pointer rounded-full bg-white/10 transition-all hover:h-2.5"
          >
            {hoverTime !== null && (
              <div
                className="absolute -top-7 -translate-x-1/2 rounded-md bg-neutral-900 border border-neutral-700 px-2 py-0.5 text-[10px] font-mono text-neutral-200 shadow-xl pointer-events-none z-10"
                style={{ left: `${hoverPosition}%` }}
              >
                {formatTime(hoverTime)}
              </div>
            )}

            <div
              className={`absolute top-0 left-0 h-full rounded-full bg-gradient-to-r ${theme.scrubberGradient}`}
              style={{ width: `${progressPercentage}%` }}
            />

            <div
              className="absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-white shadow-lg transition-transform scale-0 group-hover:scale-100 -ml-1.5 pointer-events-none"
              style={{ left: `${progressPercentage}%` }}
            />
          </div>

          <div className="flex justify-between text-xs font-mono text-neutral-400 select-none">
            <span className="text-white/90 font-semibold">{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const rates = [0.75, 1, 1.25, 1.5];
                const nextIdx = (rates.indexOf(playbackRate) + 1) % rates.length;
                setPlaybackRate(rates[nextIdx]);
              }}
              className="px-2 py-1 rounded-lg text-[11px] font-mono font-medium border border-white/10 bg-white/[0.04] text-neutral-300 hover:text-white transition-colors"
              title="Playback Speed"
            >
              {playbackRate}x
            </button>

            <button
              type="button"
              onClick={() => setIsLooping(!isLooping)}
              className={`p-1.5 rounded-lg transition-colors ${
                isLooping
                  ? "bg-white/15 text-white border border-white/25"
                  : "text-neutral-400 hover:text-white"
              }`}
              title="Loop Song"
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, currentTime - 5))}
              className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-all active:scale-95"
              title="Rewind 5s"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onPlayPause}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-xl shadow-white/20 transition-all hover:scale-105 active:scale-95"
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSeek(Math.min(duration, currentTime + 5))}
              className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-all active:scale-95"
              title="Forward 5s"
            >
              <RotateCw className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className="p-1.5 rounded-full text-neutral-400 hover:text-white transition-colors"
              title={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : volume < 0.5 ? (
                <Volume1 className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>

            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                setVolume(parseFloat(e.target.value));
                if (isMuted) setIsMuted(false);
              }}
              className="w-16 h-1 bg-neutral-800 rounded-lg appearance-none cursor-pointer"
              title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
