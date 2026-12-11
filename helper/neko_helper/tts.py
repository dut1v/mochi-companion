import io
import re
import threading
import wave
from pathlib import Path

import numpy as np

SAMPLE_RATE = 24000
_NAME = re.compile(r'^[a-z]{2}_[a-z]+$')


def parse_voice_spec(spec: str) -> list[tuple[str, float]]:
    """'af_heart' or 'af_heart:3,af_bella:1' -> [(name, weight)], weights normalized to sum 1."""
    parts = [p.strip() for p in spec.split(',')]
    items: list[tuple[str, float]] = []
    for part in parts:
        name, sep, w = part.partition(':')
        name = name.strip()
        if not _NAME.match(name):
            raise ValueError(f'bad voice name: {name!r}')
        weight = 1.0
        if sep:
            try:
                weight = float(w)
            except ValueError:
                raise ValueError(f'bad voice weight: {w!r}') from None
        if not weight > 0 or weight == float('inf'):
            raise ValueError(f'voice weight must be positive: {w!r}')
        items.append((name, weight))
    total = sum(w for _, w in items)
    return [(n, w / total) for n, w in items]


def to_wav_bytes(samples: np.ndarray, sample_rate: int) -> bytes:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype('<i2')
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


class KokoroTts:
    def __init__(self, model_path: str, voices_path: str) -> None:
        for p in (model_path, voices_path):
            if not Path(p).is_file():
                raise FileNotFoundError(p)
        from kokoro_onnx import Kokoro

        self._kokoro = Kokoro(model_path, voices_path)
        self._voices = set(self._kokoro.get_voices())
        self._lock = threading.Lock()

    def synth(self, text: str, voice: str, speed: float) -> bytes:
        if not text.strip():
            raise ValueError('nothing to say')
        blend = parse_voice_spec(voice)
        for name, _ in blend:
            if name not in self._voices:
                raise ValueError(f'unknown voice: {name}')
        with self._lock:
            style = sum(w * self._kokoro.get_voice_style(n) for n, w in blend)
            samples, rate = self._kokoro.create(text, voice=style, speed=speed, lang='en-us')
        return to_wav_bytes(samples, rate)
