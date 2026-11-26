import os
import re
import json
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple

from key_manager import key_manager

logger = logging.getLogger("karaoke.translator")

_GENAI_SDK = None
try:
    from google import genai
    from google.genai import types
    _GENAI_SDK = "genai"
except ImportError:
    logger.warning("google-genai SDK not installed.")

MIME_BY_EXT = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/mp4",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".wma": "audio/x-ms-wma",
}

MAX_INLINE_AUDIO_BYTES = 18 * 1024 * 1024  # 18 MB safe inline threshold


def _get_candidate_models() -> List[str]:
    primary = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview").strip()
    candidates = [
        primary,
        "gemini-3-flash-preview",
        "gemini-3.8-flash",
        "gemini-3.1-flash-lite-preview",
    ]
    deduped: List[str] = []
    for m in candidates:
        if m and m not in deduped:
            deduped.append(m)
    return deduped


def _clean_json_text(raw: str) -> str:
    text = (raw or "").strip()
    if text.startswith("```json"):
        text = text[7:]
    elif text.startswith("```"):
        text = text[3:]
    if text.endswith("```"):
        text = text[:-3]
    return text.strip()


def _unwrap_gemini_payload(parsed: Any) -> Dict[str, Any]:
    """
    Normalize Gemini JSON output whether it returned:
      - {"detected_language": "...", "lines": [...]}
      - [{"detected_language": "...", "lines": [...]}]
      - [{"start": ..., "text": ...}, ...]
    """
    if isinstance(parsed, dict):
        return parsed
    if isinstance(parsed, list) and parsed:
        first = parsed[0]
        if isinstance(first, dict) and "lines" in first:
            return first
        if isinstance(first, dict):
            return {"lines": parsed}
    return {}


def _format_seconds_mmss(seconds: float) -> str:
    secs = max(0.0, float(seconds))
    mins = int(secs // 60)
    rem = secs - (mins * 60)
    return f"{mins:02d}:{rem:05.2f}"


def _parse_timestamp_to_seconds(value: Any) -> Optional[float]:
    """
    Parse 'MM:SS.xx', 'HH:MM:SS.xx', or numeric seconds safely into float seconds.
    """
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return round(float(value), 2)

    s = str(value).strip()
    if not s:
        return None

    # Handle MM:SS.xx or HH:MM:SS.xx
    if ":" in s:
        parts = s.split(":")
        try:
            if len(parts) == 2:
                mins = float(parts[0])
                secs = float(parts[1])
                return round(mins * 60.0 + secs, 2)
            if len(parts) == 3:
                hrs = float(parts[0])
                mins = float(parts[1])
                secs = float(parts[2])
                return round(hrs * 3600.0 + mins * 60.0 + secs, 2)
        except ValueError:
            return None

    # Fallback numeric string
    m = re.match(r"^(\d+(?:\.\d+)?)$", s)
    if m:
        return round(float(m.group(1)), 2)
    return None


def _normalize_song_language(song_language: str, detected_whisper_lang: Optional[str]) -> str:
    lang = (song_language or "auto").lower().strip()
    if lang in {"tamil", "hindi", "english"}:
        return lang
    wl = (detected_whisper_lang or "").lower().strip()
    if wl in {"ta", "tamil"}:
        return "tamil"
    if wl in {"hi", "hindi", "ur", "urdu"}:
        return "hindi"
    if wl in {"en", "english"}:
        return "english"
    return "tamil"


def _call_gemini_json(contents: Any) -> Tuple[Any, int, str]:
    """
    Execute a Gemini JSON request using Round-Robin API keys and fallback model list.
    Returns (parsed_json, key_slot_used, model_used).
    """
    if not _GENAI_SDK:
        raise RuntimeError("google-genai SDK is unavailable.")
    if key_manager.key_count() == 0:
        raise RuntimeError("No valid Gemini API keys configured.")

    models_to_try = _get_candidate_models()

    def _run_with_key(api_key: str) -> Tuple[Any, str]:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(api_version="v1beta", timeout=90000),
        )
        last_model_err: Optional[Exception] = None
        for model_name in models_to_try:
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.1,
                        thinking_config=types.ThinkingConfig(thinking_budget=256),
                    ),
                )
                cleaned = _clean_json_text(response.text or "")
                parsed = json.loads(cleaned)
                return parsed, model_name
            except Exception as exc:
                err_str = str(exc)
                if (
                    "404" in err_str
                    or "NOT_FOUND" in err_str
                    or "503" in err_str
                    or "UNAVAILABLE" in err_str
                ):
                    logger.warning(f"Model '{model_name}' unavailable/overloaded ({exc}); trying fallback model...")
                    last_model_err = exc
                    continue
                raise
        raise RuntimeError(f"All candidate models unavailable: {last_model_err}")

    (parsed, model_used), key_slot = key_manager.execute_with_round_robin(_run_with_key)
    return parsed, key_slot, model_used


def _build_audio_part(audio_path: Optional[str]) -> Optional[Any]:
    if not audio_path or not _GENAI_SDK:
        return None
    path = Path(audio_path)
    if not path.exists() or not path.is_file():
        return None
    size = path.stat().st_size
    if size == 0 or size > MAX_INLINE_AUDIO_BYTES:
        return None
    mime_type = MIME_BY_EXT.get(path.suffix.lower(), "audio/mpeg")
    try:
        data = path.read_bytes()
        return types.Part.from_bytes(data=data, mime_type=mime_type)
    except Exception as exc:
        logger.warning(f"Could not attach audio bytes for Gemini: {exc}")
        return None


def _script_spec_for_language(lang: str) -> Dict[str, Any]:
    if lang == "tamil":
        return {
            "scripts": ["tanglish", "tamil"],
            "default_script": "tanglish",
            "instructions": (
                '- "tanglish": Clean, natural, singable Tanglish (Tamil written in English letters using standard South Indian song spelling — '
                'e.g. "Adiye aeroplane pola naan parakkuren di mela", "Un vizhigalil viluntha naatkalil"). '
                'Spell Tamil words naturally and phonetically; avoid garbled nonsense syllables.\n'
                '- "tamil": Accurate, idiomatic Tamil Unicode script (தமிழ், e.g. "அடியே ஏரோபிளேன் போல நான் பறக்குறேன் டி மேல").'
            ),
        }
    if lang == "hindi":
        return {
            "scripts": ["hinglish", "hindi"],
            "default_script": "hinglish",
            "instructions": (
                '- "hinglish": Clean, natural Hinglish (Hindi written in English letters as sung — e.g. "Tum hi ho ab tum hi ho").\n'
                '- "hindi": Accurate Hindi Devanagari Unicode script (हिन्दी, e.g. "तुम ही हो अब तुम ही हो").'
            ),
        }
    return {
        "scripts": ["english"],
        "default_script": "english",
        "instructions": (
            '- "english": Clean, accurate English song lyrics matching the vocals.'
        ),
    }


def _normalize_ai_lines(
    raw_lines: List[Dict[str, Any]],
    scripts: List[str],
    duration: float,
) -> Dict[str, List[Dict[str, Any]]]:
    """
    Parse MM:SS.xx timestamps cleanly, enforce strict chronological bounds within song duration,
    and build aligned script arrays.
    """
    parsed_items: List[Dict[str, Any]] = []
    for row in raw_lines:
        if not isinstance(row, dict) or row.get("skip") is True:
            continue
        start_s = _parse_timestamp_to_seconds(row.get("start"))
        end_s = _parse_timestamp_to_seconds(row.get("end"))
        if start_s is None:
            continue
        if end_s is None or end_s <= start_s:
            end_s = round(start_s + 2.5, 2)

        # Clamp strictly within audio duration if known
        if duration > 0:
            if start_s >= duration:
                continue
            end_s = min(end_s, round(duration, 2))
            if end_s <= start_s:
                continue

        # Ensure at least one script has meaningful text
        texts = {s: str(row.get(s, "")).strip() for s in scripts}
        fallback_text = str(row.get("text", "")).strip()
        if not any(texts.values()) and not fallback_text:
            continue

        parsed_items.append({
            "start": start_s,
            "end": end_s,
            "texts": texts,
            "fallback": fallback_text,
        })

    # Sort chronologically and resolve minor overlaps without shifting real timing
    parsed_items.sort(key=lambda item: item["start"])
    scripts_map: Dict[str, List[Dict[str, Any]]] = {s: [] for s in scripts}

    prev_end = 0.0
    for idx, item in enumerate(parsed_items, start=1):
        start_s = max(item["start"], prev_end) if item["start"] < prev_end - 0.15 else item["start"]
        if duration > 0 and start_s >= duration:
            break
        end_s = max(round(start_s + 0.4, 2), item["end"])
        if duration > 0:
            end_s = min(end_s, round(duration, 2))
        prev_end = end_s

        for s in scripts:
            txt = item["texts"].get(s) or item["fallback"] or next((v for v in item["texts"].values() if v), "")
            scripts_map[s].append({
                "id": idx,
                "start": round(start_s, 2),
                "end": round(end_s, 2),
                "text": txt,
            })

    return scripts_map


def _fallback_direct_audio_transcription(
    audio_path: str,
    song_language: str,
    duration: float,
) -> Optional[Dict[str, Any]]:
    """
    Listen directly to audio and output strict MM:SS.xx timestamps + clean multi-script lyrics.
    """
    audio_part = _build_audio_part(audio_path)
    if audio_part is None:
        return None

    lang_instruction = (
        "Detect whether the song is primarily Tamil, Hindi, or English."
        if song_language == "auto"
        else f"The song language is {song_language}."
    )
    dur_str = _format_seconds_mmss(duration) if duration > 0 else "unknown"

    prompt = f"""Listen carefully to this entire song (total duration: {dur_str}).
Extract EVERY sung vocal line with TRUE acoustic start and end timestamps in "MM:SS.xx" string format.
{lang_instruction}

CRITICAL TIMING RULES:
1. EVERY timestamp MUST be a string in "MM:SS.xx" format (e.g. "00:12.40", "01:02.50", "02:15.80").
2. Total duration is {dur_str} — NEVER output timestamps past {dur_str}.
3. NEVER invent a uniform fixed-interval grid (such as adding +3.5s or +4.0s to every line). Measure the REAL moment each sung phrase starts and ends in the audio, including pauses, fast phrases, and instrumental gaps.
4. Keep each line short (1 sung phrase per entry, typically 2 to 5 seconds) so karaoke highlighting matches the singing beat-by-beat.
5. Skip purely instrumental intros/interludes.

Return ONLY valid JSON:
{{
  "detected_language": "tamil" | "hindi" | "english",
  "lines": [
    {{
      "start": "00:10.20",
      "end": "00:13.60",
      "tanglish": "...",
      "tamil": "...",
      "hinglish": "...",
      "hindi": "...",
      "english": "..."
    }}
  ]
}}
Populate ONLY the script fields matching the language:
- tamil -> "tanglish" and "tamil"
- hindi -> "hinglish" and "hindi"
- english -> "english"
"""
    parsed, key_slot, model_used = _call_gemini_json([audio_part, prompt])
    payload = _unwrap_gemini_payload(parsed)
    if not payload.get("lines"):
        return None

    resolved_lang = _normalize_song_language(payload.get("detected_language", song_language), None)
    spec = _script_spec_for_language(resolved_lang)
    scripts_map = _normalize_ai_lines(payload["lines"], spec["scripts"], duration)

    return {
        "song_language": resolved_lang,
        "available_scripts": spec["scripts"],
        "default_script": spec["default_script"],
        "lyrics_by_script": scripts_map,
        "ai_enhanced": True,
        "key_slot_used": key_slot,
        "model_used": model_used,
    }


def generate_all_lyrics(
    audio_path: Optional[str],
    whisper_lyrics: List[Dict[str, Any]],
    song_language: str = "auto",
    detected_whisper_lang: Optional[str] = None,
    duration: float = 0.0,
) -> Dict[str, Any]:
    """
    Generates synchronized lyrics for ALL target scripts of the song in one saved package:
      - tamil   -> ['tanglish', 'tamil']
      - hindi   -> ['hinglish', 'hindi']
      - english -> ['english']

    Combines Whisper's real audio-frame timestamps as anchors with Gemini listening directly
    to the audio to fix misheard words, fill any missed vocal passages, and keep strict MM:SS.xx sync.
    """
    resolved_lang = _normalize_song_language(song_language, detected_whisper_lang)

    if len(whisper_lyrics) < 3 and duration > 20.0 and audio_path and key_manager.key_count() > 0:
        try:
            logger.info("Whisper returned sparse segments; using Gemini direct MM:SS.xx audio transcription...")
            direct = _fallback_direct_audio_transcription(audio_path, song_language, duration)
            if direct and any(direct["lyrics_by_script"].values()):
                return direct
        except Exception as exc:
            logger.warning(f"Gemini direct audio fallback failed: {exc}")

    if not whisper_lyrics:
        spec = _script_spec_for_language(resolved_lang)
        return {
            "song_language": resolved_lang,
            "available_scripts": spec["scripts"],
            "default_script": spec["default_script"],
            "lyrics_by_script": {s: [] for s in spec["scripts"]},
            "ai_enhanced": False,
            "key_slot_used": None,
            "model_used": None,
        }

    clean_whisper = [
        {
            "id": int(item["id"]),
            "start": float(item["start"]),
            "end": float(item["end"]),
            "text": str(item["text"]).strip(),
        }
        for item in whisper_lyrics
    ]

    if not _GENAI_SDK or key_manager.key_count() == 0:
        logger.warning("Gemini unavailable or no API keys configured; returning Whisper output.")
        spec = _script_spec_for_language(resolved_lang)
        return {
            "song_language": resolved_lang,
            "available_scripts": spec["scripts"],
            "default_script": spec["default_script"],
            "lyrics_by_script": {s: list(clean_whisper) for s in spec["scripts"]},
            "ai_enhanced": False,
            "key_slot_used": None,
            "model_used": None,
        }

    audio_part = _build_audio_part(audio_path)

    # When we have the full audio (< 18MB), let Gemini listen to the ENTIRE song with Whisper
    # anchor timestamps in MM:SS.xx format so it fixes misheard words, splits long blocks into
    # tight karaoke lines, AND fills any missed verses (e.g. between 00:06 and 01:00)!
    if audio_part is not None:
        dur_str = _format_seconds_mmss(duration) if duration > 0 else "unknown"
        anchors = [
            {
                "start": _format_seconds_mmss(row["start"]),
                "end": _format_seconds_mmss(row["end"]),
                "whisper_hint": row["text"],
            }
            for row in clean_whisper
        ]

        if song_language.lower() == "auto":
            lang_section = (
                "First, detect the primary song language ('tamil', 'hindi', or 'english') from the audio.\n"
                "Then populate the matching script fields for EVERY line:\n"
                '- If "tamil": "tanglish" (clean natural phonetic Tamil in English letters) AND "tamil" (accurate Tamil script தமிழ்).\n'
                '- If "hindi": "hinglish" (clean natural phonetic Hindi in English letters) AND "hindi" (accurate Hindi Devanagari script).\n'
                '- If "english": "english" (accurate English lyrics).'
            )
        else:
            spec = _script_spec_for_language(resolved_lang)
            lang_section = (
                f'The song language is "{resolved_lang}". Populate these fields for EVERY line:\n'
                f"{spec['instructions']}"
            )

        prompt = f"""You are an expert multilingual music lyricist and karaoke synchronization engineer.
Listen carefully to the attached song audio (total duration: {dur_str}).
Below are reference timestamp anchors from Whisper (which may have misheard lyrics over background music or skipped some vocal sections).

YOUR TASK:
1. Listen carefully to the ACTUAL vocals in the audio from 00:00.00 to {dur_str}.
2. Measure the TRUE acoustic moment each sung phrase actually starts and ends in "MM:SS.xx" format:
   - CRITICAL: NEVER invent a uniform fixed-interval grid (such as adding +4.00s to every line). Real songs have pauses, fast lines, slow lines, and instrumental gaps.
   - Anchor directly to the Whisper acoustic timestamps below wherever they match a sung phrase, and listen to the audio for exact start/end times of missed verses or choruses.
   - Split long passages into natural 1-line karaoke phrases (~1.8 to 4.5 seconds each).
   - Skip instrumental intros/interludes with no singing.
3. Transcribe the REAL sung words accurately by listening closely to the singer's pronunciation (do NOT copy Whisper phonetic errors or hallucinated gibberish; write clean, natural, idiomatic Tamil/Tanglish, Hindi/Hinglish, or English song lyrics).
4. ALL "start" and "end" values MUST be strings in exact "MM:SS.xx" format (e.g. "00:12.40", "01:05.20") and NEVER exceed {dur_str}.

{lang_section}

Return ONLY valid JSON:
{{
  "detected_language": "tamil" | "hindi" | "english",
  "lines": [
    {{
      "start": "00:10.50",
      "end": "00:14.20",
      "tanglish": "...",
      "tamil": "...",
      "hinglish": "...",
      "hindi": "...",
      "english": "..."
    }}
  ]
}}

Whisper Reference Anchors:
{json.dumps(anchors, ensure_ascii=False, indent=2)}
"""
        try:
            parsed, key_slot, model_used = _call_gemini_json([audio_part, prompt])
            payload = _unwrap_gemini_payload(parsed)
            if payload.get("lines"):
                final_lang = (
                    _normalize_song_language(payload.get("detected_language", resolved_lang), detected_whisper_lang)
                    if song_language.lower() == "auto"
                    else resolved_lang
                )
                spec = _script_spec_for_language(final_lang)
                scripts_map = _normalize_ai_lines(payload["lines"], spec["scripts"], duration)

                if any(scripts_map.values()):
                    logger.info(
                        f"Audio-aligned generation complete: {len(scripts_map[spec['default_script']])} lines "
                        f"(lang={final_lang}, key_slot=#{key_slot}, model={model_used})"
                    )
                    return {
                        "song_language": final_lang,
                        "available_scripts": spec["scripts"],
                        "default_script": spec["default_script"],
                        "lyrics_by_script": scripts_map,
                        "ai_enhanced": True,
                        "key_slot_used": key_slot,
                        "model_used": model_used,
                    }
        except Exception as exc:
            logger.warning(f"Audio-guided Gemini alignment failed ({exc}); falling back to text-only refinement.")

    # Text-only batched refinement fallback (for huge >18MB files or audio payload error)
    spec = _script_spec_for_language(resolved_lang)
    chunk_size = 70
    merged_rows: Dict[int, Dict[str, Any]] = {}
    last_key_slot = None
    last_model_used = None
    detected_from_ai = resolved_lang

    try:
        for start_idx in range(0, len(clean_whisper), chunk_size):
            chunk = clean_whisper[start_idx : start_idx + chunk_size]
            compact_input = [{"id": row["id"], "whisper_text": row["text"]} for row in chunk]

            prompt = f"""You are an expert Tamil, Hindi, and English music lyricist.
Clean up speech-to-text errors in these lyric lines and convert them accurately.
Language: {song_language}.
Return ONLY valid JSON:
{{
  "detected_language": "tamil" | "hindi" | "english",
  "lines": [
    {{"id": 1, "tanglish": "...", "tamil": "...", "hinglish": "...", "hindi": "...", "english": "..."}}
  ]
}}
Input:
{json.dumps(compact_input, ensure_ascii=False, indent=2)}
"""
            parsed, key_slot, model_used = _call_gemini_json(prompt)
            last_key_slot = key_slot
            last_model_used = model_used
            if isinstance(parsed, dict):
                if start_idx == 0 and song_language.lower() == "auto" and parsed.get("detected_language"):
                    detected_from_ai = _normalize_song_language(parsed["detected_language"], detected_whisper_lang)
                for item in parsed.get("lines", []):
                    if isinstance(item, dict) and "id" in item:
                        merged_rows[int(item["id"])] = item

        final_lang = detected_from_ai if song_language.lower() == "auto" else resolved_lang
        spec = _script_spec_for_language(final_lang)
        lyrics_by_script: Dict[str, List[Dict[str, Any]]] = {s: [] for s in spec["scripts"]}

        for idx, orig in enumerate(clean_whisper, start=1):
            ai_item = merged_rows.get(orig["id"], {})
            for script_name in spec["scripts"]:
                converted = str(ai_item.get(script_name, "")).strip() or orig["text"]
                lyrics_by_script[script_name].append({
                    "id": idx,
                    "start": orig["start"],
                    "end": orig["end"],
                    "text": converted,
                })

        return {
            "song_language": final_lang,
            "available_scripts": spec["scripts"],
            "default_script": spec["default_script"],
            "lyrics_by_script": lyrics_by_script,
            "ai_enhanced": True,
            "key_slot_used": last_key_slot,
            "model_used": last_model_used,
        }
    except Exception as exc:
        logger.error(f"Gemini generation failed: {exc}. Using Whisper fallback.")
        return {
            "song_language": resolved_lang,
            "available_scripts": spec["scripts"],
            "default_script": spec["default_script"],
            "lyrics_by_script": {s: list(clean_whisper) for s in spec["scripts"]},
            "ai_enhanced": False,
            "key_slot_used": None,
            "model_used": None,
            "warning": str(exc),
        }


def translate_lyrics(lyrics: List[Dict[str, Any]], target_mode: str) -> List[Dict[str, Any]]:
    """On-demand conversion helper for existing lyric lines."""
    if not lyrics or target_mode.lower() == "original":
        return lyrics
    if not _GENAI_SDK or key_manager.key_count() == 0:
        return lyrics

    mode = target_mode.lower()
    descriptions = {
        "tanglish": "natural Tanglish (Tamil lyrics written in English letters)",
        "tamil": "pure Tamil Unicode script (தமிழ்)",
        "hinglish": "natural Hinglish (Hindi lyrics written in English letters)",
        "hindi": "pure Hindi Devanagari script (हिन्दी)",
        "english": "clean, natural English lyrics",
    }
    desc = descriptions.get(mode, mode)
    input_items = [{"id": item["id"], "text": item["text"]} for item in lyrics]

    prompt = f"""Convert the following song lyric lines into {desc}.
STRICT RULES:
1. ONLY convert the "text" field into {mode}.
2. Keep every "id" exact and unchanged.
3. Return ONLY a JSON array: [{{"id": 1, "text": "..."}}]

Input:
{json.dumps(input_items, ensure_ascii=False, indent=2)}
"""
    try:
        parsed, _, _ = _call_gemini_json(prompt)
        if not isinstance(parsed, list):
            return lyrics
        id_map = {int(x["id"]): str(x["text"]) for x in parsed if isinstance(x, dict) and "id" in x and "text" in x}
        return [{**orig, "text": id_map.get(int(orig["id"]), orig["text"])} for orig in lyrics]
    except Exception as exc:
        logger.error(f"On-demand translation failed: {exc}")
        return lyrics
