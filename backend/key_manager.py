import os
import re
import threading
import logging
from typing import List, Callable, TypeVar, Tuple, Any

logger = logging.getLogger("karaoke.key_manager")

T = TypeVar("T")

_PLACEHOLDER_PREFIXES = ("your_", "replace_", "example_")


def _is_valid_key(value: str) -> bool:
    cleaned = value.strip()
    if not cleaned:
        return False
    lowered = cleaned.lower()
    return not any(lowered.startswith(prefix) or "your_gemini_api_key" in lowered for prefix in _PLACEHOLDER_PREFIXES)


def _mask_key(key: str) -> str:
    if len(key) <= 8:
        return "****"
    return f"{key[:4]}...{key[-4:]}"


class GeminiKeyManager:
    """
    Thread-safe Round-Robin Gemini API key manager.

    Reads keys from:
      - GEMINI_API_KEYS (comma, semicolon, or newline separated)
      - GEMINI_API_KEY_1, GEMINI_API_KEY_2, ... (numbered env vars)
      - GEMINI_API_KEY (single fallback key)
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._index = 0
        self._keys: List[str] = []
        self.reload()

    def reload(self) -> None:
        """Reload API keys from current environment variables."""
        collected: List[str] = []

        multi = os.getenv("GEMINI_API_KEYS", "")
        if multi:
            for part in re.split(r"[,;\r\n]+", multi):
                part = part.strip()
                if _is_valid_key(part) and part not in collected:
                    collected.append(part)

        # Support numbered keys like GEMINI_API_KEY_1, GEMINI_API_KEY_2, ...
        numbered_vars = []
        for env_name, env_val in os.environ.items():
            match = re.fullmatch(r"GEMINI_API_KEY_(\d+)", env_name)
            if match and _is_valid_key(env_val):
                numbered_vars.append((int(match.group(1)), env_val.strip()))
        for _, val in sorted(numbered_vars, key=lambda item: item[0]):
            if val not in collected:
                collected.append(val)

        single = os.getenv("GEMINI_API_KEY", "").strip()
        if _is_valid_key(single) and single not in collected:
            collected.append(single)

        with self._lock:
            self._keys = collected
            if self._index >= len(self._keys):
                self._index = 0

        logger.info(f"GeminiKeyManager loaded {len(self._keys)} API key(s) for round-robin rotation.")

    def key_count(self) -> int:
        with self._lock:
            return len(self._keys)

    def masked_keys(self) -> List[str]:
        with self._lock:
            return [_mask_key(k) for k in self._keys]

    def get_next_key_with_index(self) -> Tuple[int, str]:
        """Return (1-based key slot, api_key) using strict round-robin rotation."""
        with self._lock:
            if not self._keys:
                raise RuntimeError("No valid Gemini API keys configured.")
            idx = self._index % len(self._keys)
            key = self._keys[idx]
            self._index = (self._index + 1) % len(self._keys)
            return idx + 1, key

    def execute_with_round_robin(self, fn: Callable[[str], T]) -> Tuple[T, int]:
        """
        Execute `fn(api_key)` starting from the next round-robin key.
        If a key fails (e.g. quota/429/auth error), rotates through remaining keys.
        Returns (result, key_slot_used).
        """
        with self._lock:
            total = len(self._keys)
            if total == 0:
                raise RuntimeError("No valid Gemini API keys configured.")
            start_idx = self._index % total
            # Advance pointer so consecutive requests distribute across keys evenly
            self._index = (self._index + 1) % total
            ordered_slots = [((start_idx + offset) % total) for offset in range(total)]
            keys_snapshot = list(self._keys)

        last_error: Any = None
        for attempt_idx, slot_idx in enumerate(ordered_slots):
            api_key = keys_snapshot[slot_idx]
            slot_num = slot_idx + 1
            try:
                logger.info(
                    f"Round-robin Gemini call using key #{slot_num}/{total} ({_mask_key(api_key)})"
                )
                result = fn(api_key)
                return result, slot_num
            except Exception as exc:
                last_error = exc
                logger.warning(
                    f"Gemini key #{slot_num} ({_mask_key(api_key)}) failed on attempt {attempt_idx + 1}/{total}: {exc}"
                )

        raise RuntimeError(f"All {total} Gemini API key(s) failed. Last error: {last_error}")


# Shared singleton instance
key_manager = GeminiKeyManager()
