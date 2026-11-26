import os
import uuid
import shutil
import logging
from pathlib import Path
from typing import List, Optional, Literal, Dict, Any

from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

# Load environment variables before importing modules that inspect env
load_dotenv()

from key_manager import key_manager
from storage import (
    MOVIES_DIR,
    compute_sha256,
    find_song_by_hash,
    find_song_by_id,
    save_song_to_movie_json,
    list_movies_library,
    delete_song_from_library,
)
from transcriber import extract_audio_metadata, transcribe_audio
from translator import generate_all_lyrics, translate_lyrics

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("karaoke.api")

app = FastAPI(
    title="MusicBuddy — Synchronized Lyrics & Movie Library API",
    description="Process songs once, save lyrics by movie JSON, and play with millisecond-synced multi-language scripts.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
TEMP_DIR = BASE_DIR / "uploads" / "_tmp"
TEMP_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".wma"}


class WordTimestamp(BaseModel):
    word: str
    start: float
    end: float


class LyricLine(BaseModel):
    id: int
    start: float
    end: float
    text: str
    words: Optional[List[WordTimestamp]] = None


class SongResponse(BaseModel):
    song_id: str
    audio_id: str
    audio_hash: str
    title: str
    movie: str
    movie_slug: str
    artist: str
    duration: float
    audio_url: str
    song_language: str
    detected_language: Optional[str] = None
    available_scripts: List[str]
    default_script: str
    lyrics: Dict[str, List[LyricLine]]
    cached: bool = False
    ai_enhanced: bool = True
    json_path: Optional[str] = None
    warning: Optional[str] = None


class ConvertLyricsRequest(BaseModel):
    lyrics: List[LyricLine]
    target_language: Literal["original", "tanglish", "tamil", "hinglish", "hindi", "english"]


class ConvertLyricsResponse(BaseModel):
    lyrics: List[LyricLine]
    target_language: str


def _guess_media_type(file_path: Path) -> str:
    ext = file_path.suffix.lower()
    if ext == ".wav":
        return "audio/wav"
    if ext in {".m4a", ".aac"}:
        return "audio/mp4"
    if ext == ".ogg":
        return "audio/ogg"
    if ext == ".flac":
        return "audio/flac"
    return "audio/mpeg"


@app.get("/")
def root():
    return {
        "status": "online",
        "service": "MusicBuddy Synchronized Lyrics API",
        "endpoints": {
            "inspect_audio": "POST /api/inspect-audio",
            "process_audio": "POST /api/process-audio",
            "library": "GET /api/library",
            "get_song": "GET /api/songs/{song_id}",
            "delete_song": "DELETE /api/songs/{song_id}",
            "stream_audio": "GET /api/audio/{audio_id}",
            "health": "GET /api/health",
        },
    }


@app.get("/api/health")
def health_check():
    key_manager.reload()
    movie_files = list(MOVIES_DIR.glob("*.json"))
    return {
        "status": "healthy",
        "gemini_configured": key_manager.key_count() > 0,
        "gemini_key_count": key_manager.key_count(),
        "gemini_keys_masked": key_manager.masked_keys(),
        "round_robin_enabled": key_manager.key_count() > 1,
        "whisper_model": os.getenv("WHISPER_MODEL_SIZE", "base"),
        "whisper_device": os.getenv("WHISPER_DEVICE", "cpu"),
        "saved_movies_count": len(movie_files),
    }


@app.post("/api/inspect-audio")
def inspect_audio(file: UploadFile = File(...)):
    """
    Quickly inspect an uploaded audio file:
    1. Computes SHA-256 hash to check if the song is already processed & saved.
    2. Extracts ID3 metadata (Movie/Album, Title, Artist, Language hint).
    Does NOT save duplicate files or run Whisper/Gemini.
    """
    filename = file.filename or "audio.mp3"
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed formats: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    tmp_path = TEMP_DIR / f"inspect_{uuid.uuid4()}{ext}"
    try:
        with open(tmp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        if tmp_path.stat().st_size == 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

        audio_hash = compute_sha256(tmp_path)
        existing = find_song_by_hash(audio_hash)
        metadata = extract_audio_metadata(str(tmp_path))

        return {
            "audio_hash": audio_hash,
            "already_saved": existing is not None,
            "saved_song": existing,
            "metadata": metadata,
        }
    finally:
        tmp_path.unlink(missing_ok=True)


@app.post("/api/process-audio", response_model=SongResponse)
def process_audio(
    file: UploadFile = File(...),
    movie_name: str = Form(default=""),
    song_title: str = Form(default=""),
    artist: str = Form(default=""),
    song_language: Literal["auto", "tamil", "hindi", "english"] = Form(default="auto"),
    force_reprocess: bool = Form(default=False),
):
    """
    Processes a song once and saves its audio + multi-script synchronized lyrics
    inside `backend/data/movies/<movie_slug>.json`.
    If the exact same audio file was already processed, returns the saved lyrics immediately
    without re-running Whisper or Gemini.
    """
    filename = file.filename or "audio.mp3"
    ext = Path(filename).suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed formats: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    tmp_path = TEMP_DIR / f"upload_{uuid.uuid4()}{ext}"

    try:
        with open(tmp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        file_size = tmp_path.stat().st_size
        if file_size == 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

        audio_hash = compute_sha256(tmp_path)
        existing = find_song_by_hash(audio_hash)

        # Cache hit: return previously saved lyrics & audio without re-processing
        if existing and not force_reprocess:
            stored_audio_name = existing.get("audio_filename") or f"{existing['audio_id']}{ext}"
            stored_audio_path = UPLOAD_DIR / stored_audio_name
            if not stored_audio_path.exists():
                shutil.move(str(tmp_path), str(stored_audio_path))
            else:
                tmp_path.unlink(missing_ok=True)

            logger.info(
                f"Cache HIT for '{existing.get('title')}' (movie='{existing.get('movie')}', hash={audio_hash[:10]}). "
                "Skipping Whisper/Gemini processing."
            )
            return SongResponse(
                **existing,
                cached=True,
                json_path=f"data/movies/{existing.get('movie_slug', 'independent')}.json",
            )

        # New song (or force_reprocess): extract metadata, transcribe, generate all scripts, and save
        meta = extract_audio_metadata(str(tmp_path))

        resolved_movie = movie_name.strip() or meta.get("movie") or "Independent"
        resolved_title = song_title.strip() or meta.get("title") or Path(filename).stem
        resolved_artist = artist.strip() or meta.get("artist") or "Unknown Artist"

        audio_id = existing["audio_id"] if existing and existing.get("audio_id") else str(uuid.uuid4())
        song_id = existing["song_id"] if existing and existing.get("song_id") else audio_id
        audio_filename = f"{audio_id}{ext}"
        saved_file_path = UPLOAD_DIR / audio_filename
        shutil.move(str(tmp_path), str(saved_file_path))

        logger.info(
            f"Processing new song '{resolved_title}' (movie='{resolved_movie}', lang={song_language}, size={file_size}B)"
        )

        whisper_hint = song_language if song_language != "auto" else meta.get("language_hint")
        transcription_mode = os.getenv("TRANSCRIPTION_MODE", "hybrid").lower().strip()

        # Refresh keys in case .env was updated
        key_manager.reload()

        if transcription_mode == "gemini" and key_manager.key_count() > 0:
            duration = float(meta.get("duration") or 0.0)
            logger.info(
                f"Using fast Gemini direct-audio mode for '{resolved_title}' (duration={duration}s)"
            )
            transcription = {"duration": duration, "detected_language": whisper_hint, "lyrics": []}
            generated = generate_all_lyrics(
                audio_path=str(saved_file_path),
                whisper_lyrics=[],
                song_language=song_language,
                detected_whisper_lang=whisper_hint,
                duration=duration,
            )
            # Fall back to Whisper only if Gemini direct audio failed completely
            if not generated.get("ai_enhanced"):
                logger.warning("Gemini direct mode did not succeed; falling back to Whisper.")
                transcription = transcribe_audio(str(saved_file_path), song_language=whisper_hint)
                duration = transcription.get("duration") or duration
                generated = generate_all_lyrics(
                    audio_path=str(saved_file_path),
                    whisper_lyrics=transcription.get("lyrics", []),
                    song_language=song_language,
                    detected_whisper_lang=transcription.get("detected_language"),
                    duration=duration,
                )
        else:
            transcription = transcribe_audio(str(saved_file_path), song_language=whisper_hint)
            duration = transcription.get("duration") or meta.get("duration") or 0.0
            generated = generate_all_lyrics(
                audio_path=str(saved_file_path),
                whisper_lyrics=transcription.get("lyrics", []),
                song_language=song_language,
                detected_whisper_lang=transcription.get("detected_language"),
                duration=duration,
            )

        song_record: Dict[str, Any] = {
            "song_id": song_id,
            "audio_id": audio_id,
            "audio_hash": audio_hash,
            "audio_filename": audio_filename,
            "original_filename": filename,
            "title": resolved_title,
            "movie": resolved_movie,
            "artist": resolved_artist,
            "duration": round(float(duration), 2),
            "audio_url": f"/api/audio/{audio_id}",
            "song_language": generated["song_language"],
            "detected_language": transcription.get("detected_language"),
            "available_scripts": generated["available_scripts"],
            "default_script": generated["default_script"],
            "lyrics": generated["lyrics_by_script"],
            "ai_enhanced": generated.get("ai_enhanced", False),
            "warning": generated.get("warning"),
        }

        saved_json_path = save_song_to_movie_json(song_record)
        # Re-read movie_slug set by save_song_to_movie_json
        from storage import slugify_movie_name
        movie_slug = slugify_movie_name(resolved_movie)

        return SongResponse(
            **song_record,
            movie_slug=movie_slug,
            cached=False,
            json_path=f"data/movies/{saved_json_path.name}",
        )

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(f"Error processing audio: {exc}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Audio processing failed: {str(exc)}",
        )
    finally:
        tmp_path.unlink(missing_ok=True)


@app.get("/api/library")
def get_library():
    """Return all saved movies and songs stored in movie JSON files."""
    return {"movies": list_movies_library()}


@app.get("/api/songs/{song_id}")
def get_saved_song(song_id: str):
    """Retrieve a saved song and all of its pre-generated synchronized scripts."""
    song = find_song_by_id(song_id)
    if not song:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved song not found")
    return {
        **song,
        "cached": True,
        "json_path": f"data/movies/{song.get('movie_slug', 'independent')}.json",
    }


@app.delete("/api/songs/{song_id}")
def delete_saved_song(song_id: str):
    """Delete a saved song from its movie JSON file."""
    song = find_song_by_id(song_id)
    if not song:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved song not found")

    deleted = delete_song_from_library(song_id)
    if deleted and song.get("audio_filename"):
        audio_path = UPLOAD_DIR / song["audio_filename"]
        audio_path.unlink(missing_ok=True)
    return {"deleted": deleted, "song_id": song_id}


@app.post("/api/convert-lyrics", response_model=ConvertLyricsResponse)
def convert_existing_lyrics(payload: ConvertLyricsRequest):
    """On-demand script conversion helper using Round-Robin Gemini API keys."""
    raw_lyrics = [item.model_dump() for item in payload.lyrics]
    converted = translate_lyrics(raw_lyrics, target_mode=payload.target_language)
    return ConvertLyricsResponse(
        lyrics=[LyricLine(**item) for item in converted],
        target_language=payload.target_language,
    )


@app.get("/api/audio/{audio_id}")
async def get_audio_file(audio_id: str):
    """Streams stored audio with HTTP Range support for seeking."""
    matched = [p for p in UPLOAD_DIR.glob(f"{audio_id}.*") if p.is_file()]
    if not matched:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio file not found")

    file_path = matched[0]
    return FileResponse(
        path=str(file_path),
        media_type=_guess_media_type(file_path),
        filename=file_path.name,
    )
