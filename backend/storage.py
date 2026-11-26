import hashlib
import json
import logging
import re
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger("karaoke.storage")

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MOVIES_DIR = DATA_DIR / "movies"
MOVIES_DIR.mkdir(parents=True, exist_ok=True)

_STORAGE_LOCK = threading.Lock()


def compute_sha256(file_path: Path) -> str:
    """Compute SHA-256 hex digest of a file in 1MB chunks."""
    hasher = hashlib.sha256()
    with open(file_path, "rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            hasher.update(chunk)
    return hasher.hexdigest()


def slugify_movie_name(movie_name: str) -> str:
    """Convert movie name into a safe, deterministic filename slug."""
    cleaned = (movie_name or "").strip()
    if not cleaned:
        return "independent"
    ascii_slug = re.sub(r"[^a-z0-9]+", "_", cleaned.lower()).strip("_")
    if ascii_slug:
        return ascii_slug[:80]
    short_hash = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:10]
    return f"movie_{short_hash}"


def _movie_file_path(movie_name: str) -> Path:
    return MOVIES_DIR / f"{slugify_movie_name(movie_name)}.json"


def _read_movie_file(path: Path) -> Dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def _write_movie_file(path: Path, data: Dict[str, Any]) -> None:
    MOVIES_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".json.tmp")
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    tmp_path.replace(path)


def find_song_by_hash(audio_hash: str) -> Optional[Dict[str, Any]]:
    """
    Search all movie JSON files for a previously processed song matching `audio_hash`.
    Returns the saved song dict if found, else None.
    """
    if not audio_hash:
        return None
    with _STORAGE_LOCK:
        for json_file in sorted(MOVIES_DIR.glob("*.json")):
            try:
                movie_data = _read_movie_file(json_file)
                for song in movie_data.get("songs", []):
                    if song.get("audio_hash") == audio_hash:
                        return song
            except Exception as exc:
                logger.warning(f"Failed reading movie file {json_file.name}: {exc}")
    return None


def find_song_by_id(song_id: str) -> Optional[Dict[str, Any]]:
    """Look up a saved song by its song_id or audio_id across all movie JSON files."""
    if not song_id:
        return None
    with _STORAGE_LOCK:
        for json_file in sorted(MOVIES_DIR.glob("*.json")):
            try:
                movie_data = _read_movie_file(json_file)
                for song in movie_data.get("songs", []):
                    if song.get("song_id") == song_id or song.get("audio_id") == song_id:
                        return song
            except Exception as exc:
                logger.warning(f"Failed reading movie file {json_file.name}: {exc}")
    return None


def save_song_to_movie_json(song_record: Dict[str, Any]) -> Path:
    """
    Save or update a processed song record inside its movie's JSON file:
    `backend/data/movies/<movie_slug>.json`.
    """
    movie_name = (song_record.get("movie") or "Independent").strip() or "Independent"
    movie_slug = slugify_movie_name(movie_name)
    json_path = _movie_file_path(movie_name)
    now_iso = datetime.now(timezone.utc).isoformat()

    song_record = {
        **song_record,
        "movie": movie_name,
        "movie_slug": movie_slug,
        "updated_at": now_iso,
    }
    if "created_at" not in song_record:
        song_record["created_at"] = now_iso

    with _STORAGE_LOCK:
        if json_path.exists():
            try:
                movie_data = _read_movie_file(json_path)
            except Exception:
                movie_data = {"movie_name": movie_name, "movie_slug": movie_slug, "songs": []}
        else:
            movie_data = {"movie_name": movie_name, "movie_slug": movie_slug, "songs": []}

        songs: List[Dict[str, Any]] = movie_data.get("songs", [])
        # Replace existing entry if same audio_hash or song_id
        replaced = False
        for idx, existing in enumerate(songs):
            if (
                existing.get("audio_hash") == song_record.get("audio_hash")
                or existing.get("song_id") == song_record.get("song_id")
            ):
                songs[idx] = song_record
                replaced = True
                break
        if not replaced:
            songs.append(song_record)

        movie_data["movie_name"] = movie_name
        movie_data["movie_slug"] = movie_slug
        movie_data["updated_at"] = now_iso
        movie_data["songs"] = songs

        _write_movie_file(json_path, movie_data)

    logger.info(f"Saved song '{song_record.get('title')}' into movie JSON: {json_path}")
    return json_path


def list_movies_library() -> List[Dict[str, Any]]:
    """Return all saved movies and lightweight song summaries for library display."""
    movies: List[Dict[str, Any]] = []
    with _STORAGE_LOCK:
        for json_file in sorted(MOVIES_DIR.glob("*.json")):
            try:
                movie_data = _read_movie_file(json_file)
                songs_summary = []
                for s in movie_data.get("songs", []):
                    songs_summary.append({
                        "song_id": s.get("song_id"),
                        "audio_id": s.get("audio_id"),
                        "title": s.get("title"),
                        "movie": s.get("movie"),
                        "artist": s.get("artist"),
                        "duration": s.get("duration", 0.0),
                        "song_language": s.get("song_language"),
                        "available_scripts": s.get("available_scripts", []),
                        "default_script": s.get("default_script"),
                        "audio_url": s.get("audio_url"),
                        "created_at": s.get("created_at"),
                    })
                if songs_summary:
                    movies.append({
                        "movie_name": movie_data.get("movie_name", json_file.stem),
                        "movie_slug": movie_data.get("movie_slug", json_file.stem),
                        "json_file": f"data/movies/{json_file.name}",
                        "updated_at": movie_data.get("updated_at"),
                        "songs": songs_summary,
                    })
            except Exception as exc:
                logger.warning(f"Error loading movie JSON {json_file.name}: {exc}")
    movies.sort(key=lambda m: m.get("updated_at") or "", reverse=True)
    return movies


def delete_song_from_library(song_id: str) -> bool:
    """Remove a song entry from its movie JSON file (deletes empty movie JSON file)."""
    with _STORAGE_LOCK:
        for json_file in sorted(MOVIES_DIR.glob("*.json")):
            try:
                movie_data = _read_movie_file(json_file)
                songs = movie_data.get("songs", [])
                filtered = [s for s in songs if s.get("song_id") != song_id and s.get("audio_id") != song_id]
                if len(filtered) != len(songs):
                    if filtered:
                        movie_data["songs"] = filtered
                        movie_data["updated_at"] = datetime.now(timezone.utc).isoformat()
                        _write_movie_file(json_file, movie_data)
                    else:
                        json_file.unlink(missing_ok=True)
                    return True
            except Exception as exc:
                logger.warning(f"Error deleting song from {json_file.name}: {exc}")
    return False
