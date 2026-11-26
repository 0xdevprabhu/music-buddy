"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Mic2,
  Sparkles,
  ArrowLeft,
  Film,
  Play,
  Trash2,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import Uploader from "@/components/Uploader";
import AudioPlayer from "@/components/AudioPlayer";
import LyricsViewer from "@/components/LyricsViewer";
import { SongData, ScriptKey, LibraryMovie } from "@/types";
import { THEMES, THEME_LIST, ThemeId } from "@/lib/themes";

export default function Home() {
  const [currentSong, setCurrentSong] = useState<SongData | null>(null);
  const [activeScript, setActiveScript] = useState<ScriptKey>("tanglish");
  const [themeBySong, setThemeBySong] = useState<Record<string, ThemeId>>({});
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [blobUrlToRevoke, setBlobUrlToRevoke] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isKaraokeMode, setIsKaraokeMode] = useState<boolean>(false);

  const [libraryMovies, setLibraryMovies] = useState<LibraryMovie[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState<boolean>(true);
  const [loadingSongId, setLoadingSongId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const studioContainerRef = useRef<HTMLDivElement | null>(null);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  const refreshLibrary = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/api/library`);
      if (res.ok) {
        const data = await res.json();
        setLibraryMovies(data.movies || []);
      }
    } catch (err) {
      console.warn("Could not load saved movie library:", err);
    } finally {
      setIsLoadingLibrary(false);
    }
  }, [apiUrl]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiUrl}/api/library`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setLibraryMovies(data.movies || []);
        }
      })
      .catch((err) => {
        console.warn("Could not load saved movie library:", err);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingLibrary(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiUrl]);

  useEffect(() => {
    return () => {
      if (blobUrlToRevoke) {
        URL.revokeObjectURL(blobUrlToRevoke);
      }
    };
  }, [blobUrlToRevoke]);

  useEffect(() => {
    if (isKaraokeMode) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isKaraokeMode]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      if (audioRef.current && !audioRef.current.paused) {
        setCurrentTime(audioRef.current.currentTime);
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  const handlePlayPause = () => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) {
      audioRef.current.play().catch(console.error);
    } else {
      audioRef.current.pause();
    }
  };

  const handleSeek = (seconds: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = seconds;
      setCurrentTime(seconds);
    }
  };

  const openSongInPlayer = (song: SongData, rawFile?: File) => {
    if (blobUrlToRevoke) {
      URL.revokeObjectURL(blobUrlToRevoke);
      setBlobUrlToRevoke(null);
    }

    let streamUrl = song.audio_url.startsWith("http")
      ? song.audio_url
      : `${apiUrl}${song.audio_url}`;

    if (rawFile) {
      try {
        const localUrl = URL.createObjectURL(rawFile);
        streamUrl = localUrl;
        setBlobUrlToRevoke(localUrl);
      } catch (e) {
        console.warn("Falling back to server audio stream:", e);
      }
    }

    const firstScript =
      song.default_script || song.available_scripts?.[0] || "tanglish";

    setAudioUrl(streamUrl);
    setCurrentSong(song);
    setActiveScript(firstScript);
    setCurrentTime(0);
    setDuration(song.duration || 0);

    // Restore saved theme preference for this song if set previously
    try {
      const savedTheme = localStorage.getItem(`musicbuddy_theme_${song.song_id}`) as ThemeId | null;
      if (savedTheme && THEMES[savedTheme]) {
        setThemeBySong((prev) => ({ ...prev, [song.song_id]: savedTheme }));
      }
    } catch {}

    // Refresh saved library list in background
    refreshLibrary();

    setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.play().catch(console.error);
      }
    }, 250);
  };

  const handleLoadSavedSong = async (songId: string) => {
    setLoadingSongId(songId);
    try {
      const res = await fetch(`${apiUrl}/api/songs/${songId}`);
      if (!res.ok) throw new Error("Failed to load song");
      const song: SongData = await res.json();
      openSongInPlayer(song);
    } catch (err) {
      console.error("Failed loading saved song:", err);
    } finally {
      setLoadingSongId(null);
    }
  };

  const handleDeleteSavedSong = async (e: React.MouseEvent, songId: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${apiUrl}/api/songs/${songId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        refreshLibrary();
      }
    } catch (err) {
      console.error("Failed deleting song:", err);
    }
  };

  const resetSong = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setCurrentSong(null);
    setAudioUrl(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsKaraokeMode(false);
    refreshLibrary();
  };

  const activeThemeId: ThemeId = currentSong
    ? themeBySong[currentSong.song_id] || "neon"
    : "neon";
  const activeTheme = THEMES[activeThemeId];

  const handleThemeChange = (themeId: ThemeId) => {
    if (!currentSong) return;
    setThemeBySong((prev) => ({ ...prev, [currentSong.song_id]: themeId }));
    try {
      localStorage.setItem(`musicbuddy_theme_${currentSong.song_id}`, themeId);
    } catch {}
  };

  const currentLyrics =
    (currentSong && currentSong.lyrics?.[activeScript]) ||
    (currentSong && currentSong.lyrics?.[currentSong.available_scripts?.[0]]) ||
    [];

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = Math.floor(secs % 60);
    return `${mins}:${rem.toString().padStart(2, "0")}`;
  };

  return (
    <div className="relative min-h-screen flex flex-col justify-between overflow-hidden bg-[#07080d]">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          crossOrigin="anonymous"
          preload="auto"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onLoadedMetadata={() => {
            if (audioRef.current) {
              setDuration(audioRef.current.duration || currentSong?.duration || 0);
            }
          }}
          onTimeUpdate={() => {
            if (!isPlaying && audioRef.current) {
              setCurrentTime(audioRef.current.currentTime);
            }
          }}
        />
      )}

      {/* Ambient Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div className="ambient-blob-1 absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full bg-purple-600/20 blur-[140px]" />
        <div className="ambient-blob-2 absolute top-1/3 -right-40 h-[600px] w-[600px] rounded-full bg-pink-600/15 blur-[160px]" />
        <div className="absolute -bottom-40 left-1/3 h-[500px] w-[500px] rounded-full bg-blue-600/15 blur-[150px]" />
      </div>

      {/* Header */}
      <header className="w-full border-b border-white/5 bg-black/40 backdrop-blur-xl sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-500 shadow-lg shadow-purple-500/25">
              <Mic2 className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold tracking-tight text-white">MusicBuddy</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  Sync Player
                </span>
              </div>
              <p className="text-xs text-neutral-400">
                Tamil (Tanglish) • Hindi (Hinglish) • English • Movie JSON Library
              </p>
            </div>
          </div>

          {currentSong && (
            <button
              type="button"
              onClick={resetSong}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-neutral-900/60 hover:bg-neutral-800 text-xs font-medium text-neutral-300 hover:text-white transition-all shadow-md"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Upload / Library</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 flex flex-col">
        {!currentSong ? (
          <div className="flex flex-col items-center space-y-10 my-auto">
            <div className="text-center space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-purple-500/30 bg-purple-950/30 text-xs font-medium text-purple-300 shadow-inner">
                <Sparkles className="h-3.5 w-3.5 text-pink-400" />
                <span>Process Once • Save by Movie JSON • Play Synchronized</span>
              </div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
                Upload &amp; Generate{" "}
                <span className="text-gradient">Synced Lyrics</span>
              </h1>
              <p className="text-sm sm:text-base text-neutral-400">
                Process your Tamil, Hindi, or English song once. Lyrics are saved per movie JSON
                so re-uploading or replaying loads instantly without re-processing.
              </p>
            </div>

            <Uploader onAudioProcessed={openSongInPlayer} />

            {/* Saved Movie Library */}
            <section className="w-full max-w-4xl pt-4">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-purple-400" />
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-300">
                    Saved Movie Library
                  </h2>
                </div>
                <span className="text-xs text-neutral-500">
                  {libraryMovies.length} {libraryMovies.length === 1 ? "movie" : "movies"} saved
                </span>
              </div>

              {isLoadingLibrary ? (
                <div className="rounded-2xl border border-white/5 bg-neutral-900/30 p-6 text-center text-xs text-neutral-500">
                  Loading saved movie library...
                </div>
              ) : libraryMovies.length === 0 ? (
                <div className="rounded-2xl border border-white/5 bg-neutral-900/20 p-6 text-center text-xs text-neutral-500">
                  No songs saved yet. Upload a song above and click &ldquo;Generate &amp; Save Lyrics&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {libraryMovies.map((movie) => (
                    <div
                      key={movie.movie_slug}
                      className="rounded-2xl border border-neutral-800/80 bg-neutral-900/40 p-4 backdrop-blur-md"
                    >
                      <div className="flex items-center justify-between mb-3 pb-2 border-b border-white/5">
                        <div className="flex items-center gap-2 truncate">
                          <Film className="h-4 w-4 text-pink-400 shrink-0" />
                          <h3 className="font-semibold text-sm text-white truncate">
                            {movie.movie_name}
                          </h3>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-neutral-800 text-neutral-400 shrink-0">
                          {movie.movie_slug}.json
                        </span>
                      </div>

                      <div className="space-y-2">
                        {movie.songs.map((song) => (
                          <div
                            key={song.song_id}
                            onClick={() => handleLoadSavedSong(song.song_id)}
                            className="group flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-neutral-950/50 px-3 py-2.5 cursor-pointer hover:border-purple-500/40 hover:bg-neutral-900/80 transition-all"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-600/20 text-purple-300 group-hover:bg-purple-600 group-hover:text-white transition-colors">
                                <Play className="h-3.5 w-3.5 fill-current" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-white truncate">
                                  {loadingSongId === song.song_id ? "Loading..." : song.title}
                                </p>
                                <p className="text-[11px] text-neutral-400 truncate">
                                  {song.available_scripts.join(" • ")} •{" "}
                                  {formatDuration(song.duration)}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => handleDeleteSavedSong(e, song.song_id)}
                              className="p-1.5 rounded-lg text-neutral-600 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                              title="Delete saved song"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div
            ref={studioContainerRef}
            className={
              isKaraokeMode
                ? "fixed inset-0 z-50 p-4 sm:p-6 flex flex-col gap-4 overflow-hidden transition-colors duration-700"
                : "relative flex flex-col gap-4 w-full"
            }
            style={
              isKaraokeMode
                ? { backgroundColor: activeTheme.bgBase }
                : undefined
            }
          >
            {/* Beat-Reactive Screen Edge & Ambient Glow (responds live to --beat-energy!) */}
            <div
              className="pointer-events-none fixed inset-0 z-0 transition-colors duration-700"
              style={{
                opacity: "calc(0.22 + var(--beat-energy, 0) * 0.72)",
                background: `
                  radial-gradient(circle at 20% 25%, ${activeTheme.glowPrimaryRgba.replace(/[\d.]+\)$/, "0.24)")} 0%, transparent 48%),
                  radial-gradient(circle at 82% 70%, ${activeTheme.glowSecondaryRgba.replace(/[\d.]+\)$/, "0.24)")} 0%, transparent 50%)
                `,
                boxShadow: `inset 0 0 calc(40px + var(--beat-energy, 0) * 120px) ${activeTheme.glowPrimaryRgba.replace(
                  /[\d.]+\)$/,
                  "0.32)"
                )}`,
              }}
            />

            {/* Compact Status Bar (hidden in Fullscreen Reel Studio for clean camera framing) */}
            {!isKaraokeMode && (
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                {currentSong.cached ? (
                  <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-2 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>
                      Loaded instantly from saved library (<strong>{currentSong.json_path}</strong>)
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-2xl border border-purple-500/25 bg-purple-950/20 px-4 py-2 text-xs text-purple-200">
                    <CheckCircle2 className="h-4 w-4 text-purple-400 shrink-0" />
                    <span>
                      Generated &amp; saved to <strong>{currentSong.json_path}</strong>
                    </span>
                  </div>
                )}

                {currentSong.ai_enhanced === false && (
                  <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-950/20 px-4 py-2 text-xs text-amber-300">
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>
                      AI enhancement fallback ({currentSong.warning || "check Gemini API keys"})
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Split Reel Studio Grid: Left = Centered Lyrics | Right = Spinning CD & Player */}
            <div
              className={`relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 ${
                isKaraokeMode ? "flex-1 min-h-0" : ""
              }`}
            >
              <div className={`lg:col-span-7 ${isKaraokeMode ? "h-full min-h-0" : ""}`}>
                <LyricsViewer
                  lyrics={currentLyrics}
                  currentTime={currentTime}
                  onSeek={handleSeek}
                  activeScript={activeScript}
                  availableScripts={currentSong.available_scripts || [activeScript]}
                  onScriptChange={setActiveScript}
                  theme={activeTheme}
                  themes={THEME_LIST}
                  onThemeChange={handleThemeChange}
                  isKaraokeMode={isKaraokeMode}
                />
              </div>

              <div className={`lg:col-span-5 ${isKaraokeMode ? "h-full min-h-0" : ""}`}>
                <AudioPlayer
                  key={currentSong.song_id}
                  audioRef={audioRef}
                  studioContainerRef={studioContainerRef}
                  songId={currentSong.song_id}
                  theme={activeTheme}
                  isPlaying={isPlaying}
                  currentTime={currentTime}
                  duration={duration}
                  onPlayPause={handlePlayPause}
                  onSeek={handleSeek}
                  title={currentSong.title}
                  artist={`${currentSong.movie} • ${currentSong.artist}`}
                  isKaraokeMode={isKaraokeMode}
                  onToggleKaraokeMode={() => setIsKaraokeMode(!isKaraokeMode)}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="w-full border-t border-white/5 py-4 text-center text-xs text-neutral-500">
        <p>MusicBuddy • Synchronized Lyrics Engine (Whisper + Gemini Round-Robin + Movie JSON Cache)</p>
      </footer>
    </div>
  );
}
