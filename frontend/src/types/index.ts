export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface LyricLine {
  id: number;
  start: number;
  end: number;
  text: string;
  words?: WordTimestamp[];
}

export type SongLanguage = "auto" | "tamil" | "hindi" | "english";

export type ScriptKey = "tanglish" | "tamil" | "hinglish" | "hindi" | "english";

export interface SongData {
  song_id: string;
  audio_id: string;
  audio_hash?: string;
  title: string;
  movie: string;
  movie_slug?: string;
  artist: string;
  duration: number;
  audio_url: string;
  song_language: string;
  detected_language?: string;
  available_scripts: ScriptKey[];
  default_script: ScriptKey;
  lyrics: Partial<Record<ScriptKey, LyricLine[]>>;
  cached?: boolean;
  ai_enhanced?: boolean;
  json_path?: string;
  warning?: string;
}

export interface LibrarySongSummary {
  song_id: string;
  audio_id: string;
  title: string;
  movie: string;
  artist: string;
  duration: number;
  song_language: string;
  available_scripts: ScriptKey[];
  default_script: ScriptKey;
  audio_url: string;
  created_at?: string;
}

export interface LibraryMovie {
  movie_name: string;
  movie_slug: string;
  json_file: string;
  updated_at?: string;
  songs: LibrarySongSummary[];
}

export interface UploadProgress {
  stage: "idle" | "inspecting" | "uploading" | "transcribing" | "translating" | "ready" | "error";
  message: string;
  progressPercent: number;
}
