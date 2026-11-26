"use client";

import React, { useState, useRef } from "react";
import {
  Upload,
  Sparkles,
  AlertCircle,
  FileAudio,
  Film,
  Music,
  CheckCircle2,
  Play,
  RotateCcw,
} from "lucide-react";
import { SongData, SongLanguage, UploadProgress } from "@/types";

interface UploaderProps {
  onAudioProcessed: (song: SongData, rawFile?: File) => void;
}

export default function Uploader({ onAudioProcessed }: UploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [movieName, setMovieName] = useState("");
  const [songTitle, setSongTitle] = useState("");
  const [artistName, setArtistName] = useState("");
  const [songLanguage, setSongLanguage] = useState<SongLanguage>("auto");
  const [alreadySavedSong, setAlreadySavedSong] = useState<SongData | null>(null);
  const [forceReprocess, setForceReprocess] = useState(false);

  const [progress, setProgress] = useState<UploadProgress>({
    stage: "idle",
    message: "",
    progressPercent: 0,
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const allowedExtensions = [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".wma"];
  const maxSizeBytes = 60 * 1024 * 1024; // 60MB

  const validateFile = (file: File): string | null => {
    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return `Unsupported format (${ext}). Supported formats: ${allowedExtensions.join(", ")}`;
    }
    if (file.size > maxSizeBytes) {
      return `File exceeds 60MB limit (${(file.size / (1024 * 1024)).toFixed(1)}MB).`;
    }
    return null;
  };

  const inspectSelectedFile = async (file: File) => {
    setProgress({
      stage: "inspecting",
      message: "Reading song tags & checking saved movie library...",
      progressPercent: 10,
    });

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(`${apiUrl}/api/inspect-audio`, {
        method: "POST",
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        const meta = data.metadata || {};

        if (data.already_saved && data.saved_song) {
          const saved: SongData = {
            ...data.saved_song,
            audio_url: data.saved_song.audio_url.startsWith("http")
              ? data.saved_song.audio_url
              : `${apiUrl}${data.saved_song.audio_url}`,
            cached: true,
          };
          setAlreadySavedSong(saved);
          setMovieName(saved.movie || "");
          setSongTitle(saved.title || "");
          setArtistName(saved.artist || "");
          if (
            saved.song_language === "tamil" ||
            saved.song_language === "hindi" ||
            saved.song_language === "english"
          ) {
            setSongLanguage(saved.song_language);
          }
        } else {
          setAlreadySavedSong(null);
          setMovieName(meta.movie || "");
          setSongTitle(meta.title || file.name.replace(/\.[^/.]+$/, ""));
          setArtistName(meta.artist || "");
          if (
            meta.language_hint === "tamil" ||
            meta.language_hint === "hindi" ||
            meta.language_hint === "english"
          ) {
            setSongLanguage(meta.language_hint);
          } else {
            setSongLanguage("auto");
          }
        }
      }
    } catch (err) {
      console.warn("Metadata inspect skipped:", err);
      setSongTitle(file.name.replace(/\.[^/.]+$/, ""));
    } finally {
      setProgress({ stage: "idle", message: "", progressPercent: 0 });
    }
  };

  const handleFileSelected = (file: File) => {
    const error = validateFile(file);
    if (error) {
      setErrorMessage(error);
      setSelectedFile(null);
      setAlreadySavedSong(null);
      return;
    }
    setErrorMessage(null);
    setSelectedFile(file);
    setForceReprocess(false);
    setAlreadySavedSong(null);
    setSongTitle(file.name.replace(/\.[^/.]+$/, ""));
    inspectSelectedFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileSelected(e.target.files[0]);
    }
  };

  const handlePlaySavedDirectly = () => {
    if (!alreadySavedSong) return;
    onAudioProcessed(alreadySavedSong, selectedFile || undefined);
  };

  const handleProcessUpload = async () => {
    if (!selectedFile) return;

    // Instant play if already saved and not forcing reprocess
    if (alreadySavedSong && !forceReprocess) {
      handlePlaySavedDirectly();
      return;
    }

    setErrorMessage(null);
    setProgress({
      stage: "uploading",
      message: "Uploading audio file...",
      progressPercent: 18,
    });

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("movie_name", movieName.trim());
    formData.append("song_title", songTitle.trim());
    formData.append("artist", artistName.trim());
    formData.append("song_language", songLanguage);
    formData.append("force_reprocess", forceReprocess ? "true" : "false");

    try {
      const timer1 = setTimeout(() => {
        setProgress({
          stage: "transcribing",
          message: "Extracting vocal lines & millisecond timestamps...",
          progressPercent: 52,
        });
      }, 1200);

      const timer2 = setTimeout(() => {
        setProgress({
          stage: "translating",
          message: "Generating multi-script lyrics & saving to Movie JSON...",
          progressPercent: 82,
        });
      }, 4500);

      const response = await fetch(`${apiUrl}/api/process-audio`, {
        method: "POST",
        body: formData,
      });

      clearTimeout(timer1);
      clearTimeout(timer2);

      if (!response.ok) {
        let errDetail = "Failed to process audio.";
        try {
          const errJson = await response.json();
          errDetail = errJson.detail || errDetail;
        } catch {}
        throw new Error(errDetail);
      }

      const data: SongData = await response.json();

      setProgress({
        stage: "ready",
        message: data.cached
          ? "Loaded from saved Movie JSON!"
          : "Lyrics generated & saved to Movie JSON!",
        progressPercent: 100,
      });

      onAudioProcessed(
        {
          ...data,
          audio_url: data.audio_url.startsWith("http")
            ? data.audio_url
            : `${apiUrl}${data.audio_url}`,
        },
        selectedFile
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "An error occurred while communicating with the server.";
      setErrorMessage(msg);
      setProgress({
        stage: "error",
        message: "Processing failed",
        progressPercent: 0,
      });
    }
  };

  const isBusy =
    progress.stage === "uploading" ||
    progress.stage === "transcribing" ||
    progress.stage === "translating";

  const languageOptions: {
    id: SongLanguage;
    label: string;
    desc: string;
  }[] = [
    { id: "auto", label: "Auto Detect", desc: "Detect Tamil / Hindi / English" },
    { id: "tamil", label: "Tamil", desc: "Tanglish + தமிழ்" },
    { id: "hindi", label: "Hindi", desc: "Hinglish + हिन्दी" },
    { id: "english", label: "English", desc: "English lyrics" },
  ];

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isBusy && fileInputRef.current?.click()}
        className={`relative cursor-pointer rounded-3xl border-2 border-dashed p-8 md:p-10 text-center transition-all duration-300 backdrop-blur-xl ${
          isDragging
            ? "border-purple-400 bg-purple-950/20 scale-[1.01] shadow-2xl shadow-purple-500/20"
            : "border-neutral-800 bg-neutral-900/40 hover:border-neutral-700 hover:bg-neutral-900/60 shadow-xl"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.wma"
          onChange={handleFileInput}
          className="hidden"
          disabled={isBusy}
        />

        <div className="flex flex-col items-center justify-center space-y-3">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-600/30 to-pink-600/20 border border-purple-500/30 shadow-inner">
            {selectedFile ? (
              <FileAudio className="h-8 w-8 text-purple-300" />
            ) : (
              <Upload className="h-8 w-8 text-neutral-300" />
            )}
            <div className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-purple-500 text-white shadow-lg">
              <Sparkles className="h-2.5 w-2.5" />
            </div>
          </div>

          <div>
            <h3 className="text-lg font-bold tracking-tight text-white">
              {selectedFile ? selectedFile.name : "Upload a song to generate & save lyrics"}
            </h3>
            <p className="mt-1 text-xs text-neutral-400">
              {selectedFile
                ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • ${
                    progress.stage === "inspecting" ? "Checking tags..." : "Ready"
                  }`
                : "Drag & drop MP3, WAV, M4A, FLAC, OGG up to 60MB"}
            </p>
          </div>
        </div>
      </div>

      {/* Already Saved Cache Banner */}
      {alreadySavedSong && (
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/25 p-4 text-sm">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-emerald-200">
                Already saved in &ldquo;{alreadySavedSong.movie}&rdquo; library!
              </p>
              <p className="text-xs text-emerald-300/80">
                Lyrics already processed ({alreadySavedSong.available_scripts.join(" & ")}). No re-processing needed.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setForceReprocess(!forceReprocess)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs border transition-colors ${
                forceReprocess
                  ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                  : "border-neutral-700 bg-neutral-900/70 text-neutral-300 hover:text-white"
              }`}
              title="Re-run Whisper & Gemini even though lyrics are already saved"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{forceReprocess ? "Will Re-generate" : "Re-generate"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Song & Movie Details */}
      {selectedFile && (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-neutral-800/80 bg-neutral-900/35 p-4 backdrop-blur-md">
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-1.5">
              <Film className="h-3.5 w-3.5 text-purple-400" />
              Movie Name (JSON File)
            </label>
            <input
              type="text"
              value={movieName}
              disabled={isBusy || (!!alreadySavedSong && !forceReprocess)}
              onChange={(e) => setMovieName(e.target.value)}
              placeholder="e.g. Leo, Jailer 2, Independent"
              className="w-full rounded-xl border border-neutral-800 bg-neutral-950/70 px-3 py-2 text-sm text-white placeholder-neutral-500 focus:border-purple-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-1.5">
              <Music className="h-3.5 w-3.5 text-pink-400" />
              Song Title
            </label>
            <input
              type="text"
              value={songTitle}
              disabled={isBusy || (!!alreadySavedSong && !forceReprocess)}
              onChange={(e) => setSongTitle(e.target.value)}
              placeholder="Song title"
              className="w-full rounded-xl border border-neutral-800 bg-neutral-950/70 px-3 py-2 text-sm text-white placeholder-neutral-500 focus:border-purple-500 focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>
      )}

      {/* Language Selector */}
      <div className="mt-4 rounded-2xl border border-neutral-800/80 bg-neutral-900/30 p-4 backdrop-blur-md">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2">
          Song Language & Output Scripts
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {languageOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={isBusy || (!!alreadySavedSong && !forceReprocess)}
              onClick={() => setSongLanguage(opt.id)}
              className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all disabled:opacity-60 ${
                songLanguage === opt.id
                  ? "border-purple-500 bg-purple-500/15 text-white shadow-lg shadow-purple-500/10"
                  : "border-neutral-800 bg-neutral-950/40 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200"
              }`}
            >
              <span className="font-medium text-sm text-white">{opt.label}</span>
              <span className="text-[11px] text-neutral-400 mt-0.5 leading-snug">
                {opt.desc}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Progress Indicator */}
      {isBusy && (
        <div className="mt-4 rounded-2xl border border-purple-500/30 bg-purple-950/20 p-4 backdrop-blur-lg">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-medium text-purple-200 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-purple-400 animate-ping" />
              {progress.message}
            </span>
            <span className="font-mono text-xs text-purple-300">{progress.progressPercent}%</span>
          </div>
          <div className="w-full bg-neutral-800 rounded-full h-2 overflow-hidden">
            <div
              className="bg-gradient-to-r from-purple-500 to-pink-500 h-2 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${progress.progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Error Alert */}
      {errorMessage && (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-300">
          <AlertCircle className="h-5 w-5 shrink-0 text-red-400" />
          <p className="flex-1">{errorMessage}</p>
        </div>
      )}

      {/* Generate / Play Saved Button */}
      <div className="mt-5">
        <button
          type="button"
          disabled={!selectedFile || isBusy || progress.stage === "inspecting"}
          onClick={handleProcessUpload}
          className={`w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl font-semibold text-sm transition-all shadow-xl ${
            !selectedFile || isBusy || progress.stage === "inspecting"
              ? "bg-neutral-800 text-neutral-500 cursor-not-allowed"
              : alreadySavedSong && !forceReprocess
              ? "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-600/30 hover:scale-[1.01] active:scale-[0.99]"
              : "bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white shadow-purple-600/30 hover:scale-[1.01] active:scale-[0.99]"
          }`}
        >
          {alreadySavedSong && !forceReprocess ? (
            <>
              <Play className="h-4 w-4 fill-current" />
              <span>Play Saved Song & Lyrics (Instant)</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>{isBusy ? "Generating & Saving Lyrics..." : "Generate & Save Lyrics"}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
