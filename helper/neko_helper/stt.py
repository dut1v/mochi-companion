import gc
import glob
import io
import os
import re
import site
import threading
import time
from typing import Any, Callable

import numpy as np


def add_cuda_dll_dirs(site_dirs: list[str] | None = None) -> list[str]:
    """Makes the pip-installed nvidia cuBLAS/cuDNN DLLs loadable (Windows)."""
    if site_dirs is None:
        site_dirs = site.getsitepackages()
    found: list[str] = []
    for base in site_dirs:
        found.extend(glob.glob(os.path.join(base, 'nvidia', '*', 'bin')))
    found = sorted(p for p in found if os.path.isdir(p))
    for p in found:
        if hasattr(os, 'add_dll_directory'):
            os.add_dll_directory(p)
    if found:
        os.environ['PATH'] = os.pathsep.join(found) + os.pathsep + os.environ.get('PATH', '')
    return found


add_cuda_dll_dirs()

from faster_whisper import WhisperModel  # noqa: E402
from faster_whisper.audio import decode_audio  # noqa: E402

_HALLUCINATIONS = {
    'продолжение следует',
    'субтитры сделал dimatorzok',
    'субтитры создавал dimatorzok',
    'редактор субтитров асинецкая корректор аегорова',
    'thanks for watching',
    'thank you for watching',
    'спасибо за просмотр',
}


RU_BIAS = 5


def pick_language(probs: list[tuple[str, float]]) -> str:
    # "Открой Discord" scores close to English, real English scores under 0.01 for Russian. A wrong 'en' makes whisper
    # translate the phrase into nonsense, so Russian wins unless English is clearly ahead.
    d = dict(probs)
    return 'ru' if d.get('ru', 0.0) * RU_BIAS > d.get('en', 0.0) else 'en'


def is_hallucination(text: str) -> bool:
    norm = re.sub(r'\s+', ' ', re.sub(r'[^\w\s]|_', '', text.lower())).strip()
    if not norm or not any(c.isalpha() for c in norm):
        return True
    return norm in _HALLUCINATIONS


def load_whisper(
    model: str,
    download_root: str,
    factory: Callable[..., Any] = WhisperModel,
) -> tuple[Any, str, str]:
    try:
        m = factory(model, device='cuda', compute_type='float16', download_root=download_root, local_files_only=True)
        segments, _ = m.transcribe(np.zeros(16000, np.float32), language='en')
        list(segments)
        return m, 'cuda', model
    except Exception as e:  # noqa: BLE001 - any CUDA problem means CPU fallback
        print(f'[helper] whisper on cuda failed ({e}), falling back to cpu small', flush=True)
        m = factory('small', device='cpu', compute_type='int8', download_root=download_root, local_files_only=True)
        return m, 'cpu', 'small'


class WhisperStt:
    def __init__(self, model: str, download_root: str, factory: Callable[..., Any] = WhisperModel) -> None:
        self._requested = (model, download_root, factory)
        self._model, self.device, self.model = load_whisper(model, download_root, factory)
        self._lock = threading.RLock()

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def unload(self) -> None:
        with self._lock:
            self._model = None
            gc.collect()

    def load(self) -> None:
        with self._lock:
            if self._model is None:
                self._model, self.device, self.model = load_whisper(*self._requested)

    def transcribe(self, audio: bytes):
        from .app import SttResult

        start = time.perf_counter()

        def ms() -> int:
            return int((time.perf_counter() - start) * 1000)

        try:
            arr = decode_audio(io.BytesIO(audio), sampling_rate=16000)
        except Exception as e:  # noqa: BLE001
            raise ValueError('cannot decode audio') from e
        if len(arr) < 1600:
            return SttResult('', 'en', ms())
        with self._lock:
            self.load()
            lang = pick_language(self._model.detect_language(arr)[2])
            segments, _ = self._model.transcribe(
                arr,
                language=lang,
                beam_size=5,
                vad_filter=True,
                condition_on_previous_text=False,
                temperature=0.0,
            )
            text = ' '.join(s.text.strip() for s in segments).strip()
        if is_hallucination(text):
            text = ''
        return SttResult(text, lang, ms())
