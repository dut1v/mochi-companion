from dataclasses import dataclass
from typing import Protocol

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

MAX_TTS_CHARS = 1000
MAX_STT_BYTES = 10 * 1024 * 1024


@dataclass
class SttResult:
    text: str
    language: str  # 'ru' | 'en'
    ms: int


class TtsEngine(Protocol):
    def synth(self, text: str, voice: str, speed: float) -> bytes:
        """Returns WAV bytes. Raises ValueError on an unknown voice."""
        ...


class SttEngine(Protocol):
    device: str  # 'cuda' | 'cpu'
    model: str  # 'small' | 'medium'

    def transcribe(self, audio: bytes) -> SttResult:
        """Raises ValueError on undecodable audio."""
        ...


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TTS_CHARS)
    voice: str = Field(min_length=1, max_length=200)
    speed: float = Field(ge=0.5, le=2.0)


def _error(status: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={'error': message})


def create_app(
    tts: TtsEngine | None,
    stt: SttEngine | None,
    errors: dict[str, str] | None = None,
) -> FastAPI:
    errors = errors or {}
    app = FastAPI(title='neko-helper')

    @app.middleware('http')
    async def reject_browser_requests(request: Request, call_next):
        # Browsers always attach Origin to cross-origin POSTs; the Electron main process
        # (Node fetch) does not. Refuse them so a web page cannot make us run Whisper.
        if 'origin' in request.headers:
            return _error(403, 'browser requests are not allowed')
        return await call_next(request)

    @app.get('/health')
    def health():
        return {
            'service': 'neko-helper',
            'version': 1,
            'tts': {'ready': tts is not None, 'error': errors.get('tts')},
            'stt': {
                'ready': stt is not None,
                'device': stt.device if stt else None,
                'model': stt.model if stt else None,
                'error': errors.get('stt'),
            },
        }

    @app.post('/tts')
    async def synthesize(req: TtsRequest):
        if tts is None:
            return _error(503, 'tts not available')
        try:
            wav = await run_in_threadpool(tts.synth, req.text, req.voice, req.speed)
        except ValueError as e:
            return _error(400, str(e))
        return Response(content=wav, media_type='audio/wav')

    @app.post('/stt')
    async def transcribe(request: Request):
        if stt is None:
            return _error(503, 'stt not available')
        declared = request.headers.get('content-length')
        if declared is not None and declared.isdigit() and int(declared) > MAX_STT_BYTES:
            return _error(413, 'audio too large')
        audio = await request.body()
        if len(audio) > MAX_STT_BYTES:
            return _error(413, 'audio too large')
        if not audio:
            return _error(400, 'empty body')
        try:
            result = await run_in_threadpool(stt.transcribe, audio)
        except ValueError as e:
            return _error(400, str(e))
        return {'text': result.text, 'language': result.language, 'ms': result.ms}

    return app
