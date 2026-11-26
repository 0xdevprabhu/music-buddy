import os
import re
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional

import av
from faster_whisper import WhisperModel

logger = logging.getLogger("karaoke.transcriber")

# Global singleton to avoid reloading Whisper model on every API request
_whisper_model: Optional[WhisperModel] = None
_current_model_size: Optional[str] = None

LANGUAGE_TO_WHISPER_CODE = {
    "tamil": "ta",
    "hindi": "hi",
    "english": "en",
}


def infer_song_language_from_text(value: str) -> Optional[str]:
    """Infer 'tamil', 'hindi', or 'english' from metadata genre/language tags."""
    lowered = (value or "").lower()
    if "tamil" in lowered or lowered in {"ta", "tam"}:
        return "tamil"
    if "hindi" in lowered or "bollywood" in lowered or lowered in {"hi", "hin"}:
        return "hindi"
    if "english" in lowered or lowered in {"en", "eng"}:
        return "english"
    return None


def extract_audio_metadata(audio_path: str) -> Dict[str, Any]:
    """
    Extract ID3/container tags (title, movie/album, artist, genre, duration)
    using PyAV without requiring external CLI tools.
    """
    path = Path(audio_path)
    default_title = path.stem.replace("_", " ").strip() or "Untitled Song"

    result: Dict[str, Any] = {
        "title": default_title,
        "movie": "",
        "artist": "",
        "genre": "",
        "language_hint": None,
        "duration": 0.0,
    }

    try:
        with av.open(str(path)) as container:
            if container.duration:
                result["duration"] = round(float(container.duration) / float(av.time_base), 2)

            meta = {k.lower(): v.strip() for k, v in (container.metadata or {}).items() if isinstance(v, str) and v.strip()}
            if meta.get("title"):
                result["title"] = meta["title"]
            if meta.get("album"):
                # Clean common site tags like "Movie (2024)" or "- MassTamilan" if minimal
                result["movie"] = meta["album"]
            if meta.get("artist"):
                result["artist"] = meta["artist"]
            elif meta.get("album_artist"):
                result["artist"] = meta["album_artist"]
            if meta.get("genre"):
                result["genre"] = meta["genre"]
                result["language_hint"] = infer_song_language_from_text(meta["genre"])
            if not result["language_hint"] and meta.get("language"):
                result["language_hint"] = infer_song_language_from_text(meta["language"])
    except Exception as exc:
        logger.warning(f"Could not extract metadata from {path.name}: {exc}")

    return result


def get_whisper_model() -> WhisperModel:
    """
    Lazy loads and caches the Whisper model singleton.
    Defaults to 'base' for high speed and reasonable accuracy on CPU.
    """
    global _whisper_model, _current_model_size
    model_size = os.getenv("WHISPER_MODEL_SIZE", "base")
    device = os.getenv("WHISPER_DEVICE", "cpu")
    compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8")

    if _whisper_model is None or _current_model_size != model_size:
        logger.info(f"Loading Whisper model '{model_size}' on {device} ({compute_type})...")
        try:
            _whisper_model = WhisperModel(model_size, device=device, compute_type=compute_type)
        except Exception as exc:
            logger.warning(f"Failed with compute_type={compute_type}, falling back to float32: {exc}")
            _whisper_model = WhisperModel(model_size, device=device, compute_type="float32")
        _current_model_size = model_size
        logger.info(f"Whisper model '{model_size}' loaded successfully.")

    return _whisper_model


def _split_segment_into_lines(
    words: List[Dict[str, Any]],
    fallback_text: str,
    seg_start: float,
    seg_end: float,
) -> List[Dict[str, Any]]:
    """
    Split a long Whisper segment into natural single-line karaoke phrases
    using word-level pause gaps, punctuation, and word counts.
    """
    if not words:
        end_t = round(seg_end, 2)
        start_t = round(seg_start, 2)
        if end_t <= start_t:
            end_t = round(start_t + 0.5, 2)
        return [{"start": start_t, "end": end_t, "text": fallback_text}]

    lines: List[Dict[str, Any]] = []
    current_words: List[Dict[str, Any]] = []

    for idx, w in enumerate(words):
        if current_words:
            prev = current_words[-1]
            gap = w["start"] - prev["end"]
            prev_text = prev["word"]
            has_strong_punct = bool(re.search(r"[.!?।,;]$", prev_text))

            should_break = (
                gap >= 0.55
                or (has_strong_punct and len(current_words) >= 3)
                or (len(current_words) >= 8 and gap >= 0.18)
                or len(current_words) >= 11
            )
            if should_break:
                line_text = " ".join(item["word"] for item in current_words).strip()
                if line_text:
                    s_t = round(current_words[0]["start"], 2)
                    e_t = round(current_words[-1]["end"], 2)
                    if e_t <= s_t:
                        e_t = round(s_t + 0.4, 2)
                    lines.append({
                        "start": s_t,
                        "end": e_t,
                        "text": line_text,
                        "words": list(current_words),
                    })
                current_words = []

        current_words.append(w)

    if current_words:
        line_text = " ".join(item["word"] for item in current_words).strip()
        if line_text:
            s_t = round(current_words[0]["start"], 2)
            e_t = round(current_words[-1]["end"], 2)
            if e_t <= s_t:
                e_t = round(s_t + 0.4, 2)
            lines.append({
                "start": s_t,
                "end": e_t,
                "text": line_text,
                "words": list(current_words),
            })

    return lines


def _is_hallucinated_repetition(text: str) -> bool:
    """Detect Whisper looping hallucinations like 'Paattalum Paattalum Paattalum' or 'Veli, Veli, Veli'."""
    tokens = [t.strip(".,!?।;:\"'()").lower() for t in text.split() if t.strip(".,!?।;:\"'()")]
    if len(tokens) >= 3 and len(set(tokens)) == 1:
        return True
    if len(tokens) >= 6 and len(set(tokens)) <= 2:
        return True
    return False


def transcribe_audio(audio_path: str, song_language: Optional[str] = None) -> Dict[str, Any]:
    """
    Transcribes the audio file and extracts karaoke-sized lyric lines with precise timestamps.
    """
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Audio file not found at: {audio_path}")

    model = get_whisper_model()

    whisper_lang = None
    if song_language:
        whisper_lang = LANGUAGE_TO_WHISPER_CODE.get(song_language.lower())

    logger.info(f"Transcribing {audio_path} (language hint: {whisper_lang or 'auto'})...")
    segments_gen, info = model.transcribe(
        audio_path,
        beam_size=5,
        word_timestamps=True,
        language=whisper_lang,
        condition_on_previous_text=False,
        vad_filter=False,
        no_speech_threshold=0.75,
        log_prob_threshold=-1.2,
    )

    total_duration = round(info.duration, 2) if hasattr(info, "duration") and info.duration else 0.0
    lyrics: List[Dict[str, Any]] = []
    line_id = 1

    for segment in segments_gen:
        cleaned_text = segment.text.strip()
        if not cleaned_text or _is_hallucinated_repetition(cleaned_text):
            continue
        # Skip obvious instrumental/non-vocal hallucination segments
        no_speech = getattr(segment, "no_speech_prob", 0.0) or 0.0
        avg_logprob = getattr(segment, "avg_logprob", 0.0) or 0.0
        if no_speech > 0.85 and avg_logprob < -1.5:
            continue

        words_data: List[Dict[str, Any]] = []
        if segment.words:
            for w in segment.words:
                w_text = w.word.strip()
                if w_text:
                    w_start = round(max(0.0, w.start), 2)
                    w_end = round(max(w_start + 0.05, w.end), 2)
                    if total_duration > 0:
                        if w_start >= total_duration:
                            continue
                        w_end = min(w_end, total_duration)
                    words_data.append({
                        "word": w_text,
                        "start": w_start,
                        "end": w_end,
                    })

        split_lines = _split_segment_into_lines(
            words_data,
            cleaned_text,
            segment.start,
            segment.end,
        )
        for item in split_lines:
            if _is_hallucinated_repetition(item["text"]):
                continue
            s_t = round(max(0.0, item["start"]), 2)
            e_t = round(item["end"], 2)
            if total_duration > 0:
                if s_t >= total_duration:
                    continue
                e_t = min(e_t, total_duration)
            if e_t <= s_t:
                continue
            if lyrics and abs(lyrics[-1]["start"] - s_t) < 0.2 and lyrics[-1]["text"] == item["text"]:
                continue

            lyrics.append({
                "id": line_id,
                "start": s_t,
                "end": e_t,
                "text": item["text"],
                "words": item.get("words"),
            })
            line_id += 1

    if not total_duration and lyrics:
        total_duration = lyrics[-1]["end"]

    logger.info(f"Transcription complete: {len(lyrics)} lines extracted, duration: {total_duration}s")

    return {
        "duration": total_duration,
        "detected_language": getattr(info, "language", "unknown"),
        "lyrics": lyrics,
    }
