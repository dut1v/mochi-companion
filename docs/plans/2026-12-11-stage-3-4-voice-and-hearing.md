# Neko Companion: этапы 3–4 (голос и слух). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mochi произносит свои ответы голосом Kokoro и двигает губами. По `Ctrl+Alt+Space` она слушает тебя через микрофон (по-русски или по-английски) и отвечает голосом по-английски. Если голосового помощника нет, всё работает текстом, как раньше.

**Architecture:**
- **Python-помощник `helper/`.** Это FastAPI + uvicorn на `127.0.0.1:8765`. В нём работают Kokoro (синтез речи, на процессоре) и faster-whisper (распознавание, на CUDA), снаружи он отдаёт `/health`, `/tts` и `/stt`.
- **Main-процесс Electron** запускает помощника. Поток ответа он режет на предложения, чистит их для речи и синтезирует по одному. Готовые WAV уходят в renderer тем же каналом событий хода, что и текст.
- **Renderer** проигрывает куски по порядку через Web Audio, а губы (`aa`) двигаются по громкости. По горячей клавише он пишет микрофон: MediaRecorder плюс детектор тишины по энергии сигнала. Запись уходит в main, тот её распознаёт и запускает обычный ход разговора.

**Tech Stack:** то, что уже есть, плюс:
- Python 3.12, FastAPI, uvicorn;
- kokoro-onnx 0.6 (модель Kokoro v1.0, Apache 2.0);
- faster-whisper 1.2 (CTranslate2; CUDA 12 и cuDNN 9 берутся из pip-пакетов NVIDIA);
- pytest и httpx для тестов;
- Web Audio API, MediaRecorder, `globalShortcut` из Electron.

**Spec:** `docs/2026-12-11-design.md`, разделы 6.2, 7.2 «Скорость», 7.3, 7.4, 9, 11, 12. Отдельно нужны заметки прошлого этапа: `docs/plans/2026-12-11-stage-1-2-notes.md`, раздел «Заметки для плана 2».

**Место в общей сборке:** второй план из четырёх. План 1 (оверлей и чат) готов и влит в `main`. Следующие: план 3 — события, режиссёр и режим тишины; план 4 — поручения, память, трей, настройки, `setup.ps1`.

## Предварительные условия

Пользователь заранее разрешил любые скачивания и установки для этой сборки. Источники берём только доверенные:

- **Python 3.12**: `winget install --id Python.Python.3.12`, около 30 МБ.
- **Пакеты PyPI** в `helper/.venv`, около 2 ГБ. Из них cuDNN ~700 МБ и cuBLAS ~550 МБ: это библиотеки CUDA для Whisper.
- **Kokoro v1.0** с GitHub `thewh1teagle/kokoro-onnx`, релиз `model-files-v1.1`: `kokoro-v1.0.onnx` (325 МБ) и `voices-v1.0.bin` (28 МБ). Лицензии: модель Apache 2.0, библиотека MIT.
- **faster-whisper `small` (~0,5 ГБ) и `medium` (~1,5 ГБ)** с Hugging Face `Systran/faster-whisper-*` (MIT).

**Голос выбирается на слух вместе с пользователем** (спека 7.3):
1. После Task 2 контроллер отдаёт пользователю папку `voice-samples/` и просит выбрать голос. Скорость пользователь меняет, если захочет.
2. Работа идёт дальше, ответа не ждём. Пока ответа нет, в настройках стоит `af_heart`.
3. Ответ пользователя оформляется отдельным коммитом: одна строка `voice.voice` / `voice.speed` в `config/settings.json`. Этот раздел появляется в Task 4, поэтому коммит возможен только после неё.

## Global Constraints

- **Окружение.** Корень проекта: `C:\Users\dut1v\Documents\claude works\neko-companion`. Windows 11, Node.js v26, RTX 3060 12 ГБ.
- **Python.**
  - Только 3.12, в `helper\.venv`. Голая команда `python` на этой машине — заглушка Microsoft Store, её не вызывать.
  - Звать `helper\.venv\Scripts\python.exe` или `py -3.12`.
- **Сеть: всё только на `127.0.0.1`.**
  - Ollama: `http://127.0.0.1:11434`.
  - Помощник: порт `voice.port`, по умолчанию `8765`, слушает только `127.0.0.1`.
  - Во время работы помощник в интернет не ходит: модели Whisper грузятся с `local_files_only=True`.
- **Безопасность Electron** не меняется:
  - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP прежний;
  - renderer общается только с main через `window.neko` и никогда не обращается к помощнику напрямую.
- **Разрешения.** Разрешён единственный запрос: `media` только со звуком и только от окна-оверлея. Всё остальное отклоняется.
- **Голос (TTS):**
  - Kokoro v1.0 через kokoro-onnx на процессоре, 24 кГц, моно, `lang='en-us'`;
  - голоса — американские женские `af_*`;
  - смесь голосов записывается так: `"af_heart:0.6,af_bella:0.4"` (веса нормируются);
  - скорость от 0.5 до 2.0;
  - «nya» произносится как «nyah».
- **Слух (STT):**
  - faster-whisper на CUDA float16;
  - если CUDA не завелась, запасной вариант — CPU int8 с моделью `small`;
  - многоязычная модель, но выбор языка ограничен `ru` и `en`;
  - модели лежат в `resources/whisper`.
- **Горячая клавиша.**
  - По умолчанию `Control+Alt+Space`.
  - Нажатие включает и выключает запись, удержание не используется.
  - Запись сама останавливается после `voice.silenceMs` = 1000 мс тишины.
  - Если нажать, пока Mochi говорит, она замолкает и слушает.
- **Губы.** Выражение VRM `aa` двигается по громкости звука.
- **Язык ответа.** Ответ всегда на английском. В облачке показывается исходный текст, очищенный текст уходит только в речь.
- **Скорость.** Первый звук должен прозвучать не позже чем через 2500 мс после конца фразы пользователя.
- **Урезанный режим.** Без помощника Mochi отвечает текстом и один раз пишет об этом в облачке. Ничего не виснет.
- **Работа с файлами.**
  - Файлы с не-ASCII символами (кириллица, «…», «→») писать только инструментами Write/Edit. `Set-Content` из PowerShell портит кодировку.
  - Файлы `.ps1` — только ASCII: PowerShell 5.1 читает файл без BOM в кодировке ANSI.
- **Запуск команд.**
  - npm — через `npm.cmd`: политика выполнения блокирует `npm.ps1`.
  - Скрипты — через `powershell -ExecutionPolicy Bypass -File <script>`.
- **Тесты.**
  - TypeScript: `*.test.ts` рядом с модулем, Vitest. Тестируемые модули renderer'а не трогают `document`/`window` при импорте.
  - Python: `helper/tests`, pytest.
  - Тесты, которым нужны скачанные модели, помечены `@pytest.mark.models` и пропускаются, если моделей нет.

## Review Focus

1. **Помощник не установлен, упал посреди сессии или порт 8765 занят чужой программой.**
   - Mochi отвечает текстом, а при запуске показывает сообщение в облачке.
   - Облачко прячется как обычно: событие `speech-end` приходит всегда.
   - Отказ синтеза отдельного предложения его пропускает и не ломает ход.
   - Тесты: Task 4 (`health` от чужого сервиса → `null`), Task 6 (отказ TTS).
2. **Горячую клавишу или новое сообщение нажали, пока она говорит или думает.**
   - Звук обрывается сразу.
   - Старые куски не доигрывают, и в новое облачко не попадает ничего от старого хода.
   - Тесты: Task 6 (`interrupt`), Task 7 (`PlaybackPlan.reset`, `ReplyGate.cancel`).
3. **Клавишу нажали случайно, вокруг тишина или шум.**
   - Без речи запись заканчивается сама и никуда не отправляется.
   - Галлюцинации Whisper на шуме вроде «Продолжение следует...» превращаются в «didn't catch that».
   - Тесты: Task 8 (VAD), Task 3 (`is_hallucination`), Task 6 (пустой текст распознавания).
4. **Микрофона нет или он запрещён в настройках Windows.**
   - Появляется понятное сообщение, состояние сбрасывается, клавиша снова работает.
   - Тест: Task 8 (`VoiceInput`, отказ `start`).
5. **В ответе модели кириллица, \*действия\*, эмодзи, разметка или длинная фраза без точек.**
   - В TTS уходит чистый английский текст, символы не зачитываются.
   - Длинная фраза режется на куски не длиннее 180 символов, а кусок без слов пропускается.
   - Тесты: Task 5.

---

## Структура файлов

```
neko-companion/
  scripts/setup-voice.ps1                  # Python 3.12, venv, пакеты, модели (спрашивает; -Yes без вопросов)
  helper/requirements.txt  helper/pyproject.toml
  helper/neko_helper/__init__.py
  helper/neko_helper/__main__.py           # CLI: загрузка движков, uvicorn на 127.0.0.1
  helper/neko_helper/app.py                # create_app, /health /tts /stt, SttResult, протоколы движков
  helper/neko_helper/tts.py                # parse_voice_spec, to_wav_bytes, KokoroTts
  helper/neko_helper/stt.py                # add_cuda_dll_dirs, pick_language, is_hallucination, load_whisper, WhisperStt
  helper/tests/test_app.py  test_tts.py  test_stt.py
  helper/tests/fixtures/make-fixtures.ps1  phrases.txt  ru-privet.wav  en-hello.wav
  helper/tools/voice_samples.py  helper/tools/stt_bench.py
  src/shared/notices.ts                    # тексты сообщений в облачке
  src/main/notice-channel.ts               # очередь сообщений до готовности renderer
  src/main/permissions.ts                  # isAllowedPermission
  src/main/voice/helper-client.ts          # HTTP-клиент помощника
  src/main/voice/helper-process.ts         # запуск/ожидание/остановка помощника
  src/main/voice/voice-service.ts          # состояние голоса + tts/stt с настройками
  src/main/voice/sentences.ts              # SentenceSplitter
  src/main/voice/speakable.ts              # speakableText
  src/main/voice/speech-pipeline.ts        # SpeechPipeline
  src/main/voice/hotkey.ts                 # hotkeyAction, registerVoiceHotkey
  src/main/brain/turns.ts                  # TurnRunner: ход = (STT) → разговор → речь
  src/renderer/src/voice/playback-plan.ts  # PlaybackPlan
  src/renderer/src/voice/player.ts         # SpeechPlayer (Web Audio)
  src/renderer/src/voice/mouth.ts          # levelToMouth, MouthFollower
  src/renderer/src/voice/vad.ts            # EnergyVad
  src/renderer/src/voice/recorder.ts       # MicRecorder
  src/renderer/src/voice/voice-input.ts    # VoiceInput
  src/renderer/src/ui/listen-badge.ts      # значок «listening…»
```

Изменяются:
- `src/shared/types.ts`, `ipc.ts`, `settings.ts`;
- `config/settings.json`, `config/character.md`;
- `src/main/index.ts`, `brain/brain-ipc.ts`, `brain/conversation.ts`, `brain/character.ts`, `overlay/overlay-window.ts`;
- `src/preload/index.ts`;
- `src/renderer/index.html`, `src/main.ts`, `ui/chat-controller.ts`, `ui/bubble.ts`, `ui/reply-gate.ts`, `scene/expressions.ts`;
- `.gitignore`, `package.json`.

---

### Task 1: Python-окружение и каркас помощника

**Files:**
- Create: `scripts/setup-voice.ps1`, `helper/requirements.txt`, `helper/pyproject.toml`, `helper/neko_helper/__init__.py`, `helper/neko_helper/__main__.py`, `helper/neko_helper/app.py`, `helper/tests/test_app.py`
- Modify: `.gitignore`, `package.json`

**Interfaces:**
- Produces:
```python
# helper/neko_helper/app.py
@dataclass
class SttResult:
    text: str
    language: str   # 'ru' | 'en'
    ms: int
class TtsEngine(Protocol):
    def synth(self, text: str, voice: str, speed: float) -> bytes: ...  # WAV; ValueError: bad voice
class SttEngine(Protocol):
    device: str     # 'cuda' | 'cpu'
    model: str      # 'small' | 'medium'
    def transcribe(self, audio: bytes) -> SttResult: ...  # ValueError: undecodable audio
MAX_TTS_CHARS = 1000
MAX_STT_BYTES = 10 * 1024 * 1024
def create_app(tts: TtsEngine | None, stt: SttEngine | None, errors: dict[str, str] | None = None) -> FastAPI
# helper/neko_helper/__main__.py
def load_engines(args: argparse.Namespace) -> tuple[TtsEngine | None, SttEngine | None, dict[str, str]]
```
- **HTTP-контракт** (на него опираются Tasks 2–4):
  - `GET /health` → 200:

    ```json
    {"service":"neko-helper","version":1,"tts":{"ready":bool,"error":str|null},"stt":{"ready":bool,"device":str|null,"model":str|null,"error":str|null}}
    ```
  - `POST /tts`, тело — JSON `{"text": 1..1000 символов, "voice": 1..200 символов, "speed": 0.5..2.0}`:
    - 200 — `audio/wav`;
    - 422 — тело не прошло схему;
    - 400 — `{"error": msg}`, если движок бросил `ValueError`;
    - 503 — `{"error":"tts not available"}`, если движка нет.
  - `POST /stt`, тело — сырые байты (`application/octet-stream`):
    - 200 — `{"text","language","ms"}`;
    - 400 — пустое тело или `ValueError` от движка;
    - 413 — больше `MAX_STT_BYTES`;
    - 503 — `{"error":"stt not available"}`, если движка нет.
- **CLI:**

  ```
  python -m neko_helper --port 8765 --kokoro-model P --kokoro-voices P --whisper-model medium --whisper-dir P
  ```

  Хост всегда `127.0.0.1`. В этой задаче `load_engines` возвращает `(None, None, {'tts': 'not implemented', 'stt': 'not implemented'})`.

- [ ] **Step 1: Конфиги.**
  - В `.gitignore` добавить: `helper/.venv/`, `resources/voice/`, `resources/whisper/`, `voice-samples/`, `__pycache__/`, `.pytest_cache/`.
  - `helper/requirements.txt`: `fastapi>=0.115`, `uvicorn>=0.30`, `kokoro-onnx>=0.6.1,<0.7`, `faster-whisper>=1.2,<2`, `numpy>=2`, `nvidia-cublas-cu12>=12.4`, `nvidia-cudnn-cu12==9.*`, `pytest>=8`, `httpx>=0.27`.
  - `helper/pyproject.toml` содержит только `[tool.pytest.ini_options]`: `testpaths = ["tests"]`, `markers = ["models: needs downloaded voice models (skipped when missing)"]`.

- [ ] **Step 2: Написать `scripts/setup-voice.ps1`.**
  - Только ASCII, `$ErrorActionPreference = 'Stop'`, параметр `[switch]$Yes`.
  - Перед каждой установкой и скачиванием спрашивает `Read-Host "<что и сколько МБ> [y/N]"`. С `-Yes` вопросы пропускаются.
  - Повторный запуск пропускает то, что уже есть.

  Шаги по порядку:
  1. **Найти Python 3.12.** Порядок поиска:
     - `py -3.12 -c "import sys; print(sys.executable)"`;
     - `$env:LOCALAPPDATA\Programs\Python\Python312\python.exe`;
     - `$env:ProgramFiles\Python312\python.exe`.

     Если не нашёлся, установить: `winget install --id Python.Python.3.12 -e --scope user --accept-package-agreements --accept-source-agreements`. Затем искать снова.
  2. **Окружение.** Если нет `helper\.venv`, создать: `& $py -m venv helper\.venv`.
  3. **Пакеты.** `helper\.venv\Scripts\python.exe -m pip install --upgrade pip`, затем `-m pip install -r helper\requirements.txt`.
  4. **Файлы Kokoro**, каждый — если его нет в `resources\voice\`. Качать через `Invoke-WebRequest` с `$ProgressPreference='SilentlyContinue'`, после скачивания проверить размер > 1 МБ:
     - `https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.onnx`;
     - `https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin`.
  5. **Модели Whisper.** Для `small` и `medium`, если нет папки `resources\whisper\models--Systran--faster-whisper-<m>`, выполнить:

     ```
     & $venvPy -c "from faster_whisper import download_model; download_model('<m>', cache_dir=r'<abs>\resources\whisper')"
     ```
  6. **Итог.** В конце напечатать `Voice setup complete.` и выйти с кодом 0. Любая ошибка — сообщение и `exit 1`.

- [ ] **Step 3: Выполнить установку.**
  - Запустить: `powershell -ExecutionPolicy Bypass -File scripts\setup-voice.ps1 -Yes`.
  - Ожидаемо последняя строка — `Voice setup complete.`, и существуют:
    - `helper\.venv\Scripts\python.exe`;
    - `resources\voice\kokoro-v1.0.onnx` (~325 МБ);
    - `resources\voice\voices-v1.0.bin` (~28 МБ);
    - обе папки `resources\whisper\models--Systran--faster-whisper-small|medium`.
  - Второй запуск ничего не скачивает и заканчивается той же строкой.

- [ ] **Step 4: Написать падающие тесты `helper/tests/test_app.py`** с фейковыми движками.

```python
class FakeTts:
    def __init__(self): self.calls = []
    def synth(self, text, voice, speed):
        self.calls.append((text, voice, speed))
        if voice == 'bad': raise ValueError('unknown voice: bad')
        return b'RIFF....WAVE'

class FakeStt:
    device, model = 'cuda', 'medium'
    def transcribe(self, audio):
        if audio == b'garbage': raise ValueError('cannot decode audio')
        return SttResult(text='привет', language='ru', ms=12)

def test_health_reports_engines():
    body = TestClient(create_app(FakeTts(), FakeStt())).get('/health').json()
    assert body == {'service': 'neko-helper', 'version': 1,
                    'tts': {'ready': True, 'error': None},
                    'stt': {'ready': True, 'device': 'cuda', 'model': 'medium', 'error': None}}

def test_health_without_engines():
    body = TestClient(create_app(None, None, {'tts': 'no model file', 'stt': 'cuda failed'})).get('/health').json()
    assert body['tts'] == {'ready': False, 'error': 'no model file'}
    assert body['stt'] == {'ready': False, 'device': None, 'model': None, 'error': 'cuda failed'}

def test_tts_returns_wav():  # 200, content-type starts with 'audio/wav', body == b'RIFF....WAVE', fake.calls == [('Hi.', 'af_heart', 1.0)]
def test_tts_rejects_bad_input():  # text '' -> 422; 'a'*1001 -> 422; speed 2.5 -> 422; voice 'bad' -> 400 and json == {'error': 'unknown voice: bad'}
def test_tts_unavailable():  # create_app(None, FakeStt()) -> POST /tts -> 503
def test_stt_transcribes():  # POST /stt content=b'webm', application/octet-stream -> 200 {'text':'привет','language':'ru','ms':12}
def test_stt_rejects():  # b'' -> 400; b'garbage' -> 400 {'error':'cannot decode audio'}; b'x'*(MAX_STT_BYTES+1) -> 413; no engine -> 503
```

- [ ] **Step 5: Запустить тесты: они должны упасть.**
  - Команда: `cd helper; .venv\Scripts\python.exe -m pytest -q`.
  - Ожидаемо: FAIL, `ModuleNotFoundError: neko_helper`.

- [ ] **Step 6: Реализовать каркас.**
  - `app.py`: синхронные вызовы движков — через `run_in_threadpool`. Для `/stt` сначала проверить заголовок `content-length`, потом читать тело.
  - `__init__.py`: пустой.
  - `__main__.py`:
    - argparse;
    - печатает `[helper] tts: <ready|error>` и `[helper] stt: <device/model|error>`;
    - вызывает `uvicorn.run(app, host='127.0.0.1', port=args.port, log_level='warning')`.

- [ ] **Step 7: Запустить тесты и проверить сервер руками.**
  - Тесты должны пройти: `.venv\Scripts\python.exe -m pytest -q` → PASS.
  - Запустить сервер в фоне: `.venv\Scripts\python.exe -m neko_helper --port 8765` из папки `helper`.
  - `Invoke-RestMethod http://127.0.0.1:8765/health` → `service` = `neko-helper`, `tts.ready` = `False`.
  - Остановить этот процесс.

- [ ] **Step 8: Скрипт и коммит.**
  - В `package.json` добавить скрипт `"test:helper": "cd helper && .venv\\Scripts\\python.exe -m pytest -q"`.
  - `npm.cmd run test:helper` должен пройти.
  - Коммит: `feat: python voice helper skeleton and setup script`.

---

### Task 2: Голос — Kokoro и `/tts`

**Files:**
- Create: `helper/neko_helper/tts.py`, `helper/tests/test_tts.py`, `helper/tools/voice_samples.py`
- Modify: `helper/neko_helper/__main__.py` (`load_engines` создаёт `KokoroTts`; ошибка загрузки идёт в `errors['tts']`)

**Interfaces:**
- Consumes: `TtsEngine`, `create_app` (Task 1).
- Produces:
```python
SAMPLE_RATE = 24000
def parse_voice_spec(spec: str) -> list[tuple[str, float]]   # names ^[a-z]{2}_[a-z]+$, weights > 0, normalized to sum 1
def to_wav_bytes(samples: np.ndarray, sample_rate: int) -> bytes   # mono PCM16 (stdlib wave), clipped to [-1, 1] * 32767
class KokoroTts:
    def __init__(self, model_path: str, voices_path: str) -> None   # FileNotFoundError if a file is missing
    def synth(self, text: str, voice: str, speed: float) -> bytes   # ValueError: bad spec or unknown voice
```

- [ ] **Step 1: Написать падающие тесты `helper/tests/test_tts.py`.**

  Тесты с моделями берут фикстуру `kokoro` уровня модуля. Она делает `pytest.skip`, если нет `ROOT/'resources/voice/kokoro-v1.0.onnx'` или `voices-v1.0.bin`. Здесь `ROOT = Path(__file__).resolve().parents[2]`.

```python
def test_parse_single(): assert parse_voice_spec('af_heart') == [('af_heart', 1.0)]
def test_parse_blend_normalizes(): assert parse_voice_spec('af_heart:3, af_bella:1') == [('af_heart', 0.75), ('af_bella', 0.25)]
@pytest.mark.parametrize('bad', ['', 'af_heart:0', 'af_heart:-1', 'AF_heart', 'af heart', 'af_heart:x', 'af_heart,,af_bella'])
def test_parse_rejects(bad):
    with pytest.raises(ValueError): parse_voice_spec(bad)
def test_wav_header():  # wave.open(to_wav_bytes(np.zeros(2400, np.float32), 24000)): (nchannels, sampwidth, framerate, nframes) == (1, 2, 24000, 2400)
def test_wav_clips():  # input [2.0, -2.0] -> int16 frames [32767, -32767]
@pytest.mark.models
def test_kokoro_speaks(kokoro):  # synth("Hmph. Fine, I'll help you, baka.", 'af_heart', 1.0): framerate 24000, nframes / 24000 > 0.5
@pytest.mark.models
def test_kokoro_blend(kokoro):  # synth('Nyah.', 'af_heart:0.5,af_bella:0.5', 1.1) starts with b'RIFF'
@pytest.mark.models
def test_kokoro_unknown_voice(kokoro):  # synth('Hi.', 'af_nobody', 1.0) raises ValueError
```

- [ ] **Step 2: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd run test:helper`.
  - Ожидаемо: FAIL, `ImportError: neko_helper.tts`.

- [ ] **Step 3: Реализовать `tts.py`.**
  - Смесь голосов: `style = Σ w * kokoro.get_voice_style(name)`.
  - Имя голоса проверить по `kokoro.get_voices()`.
  - Синтез: `kokoro.create(text, voice=style, speed=speed, lang='en-us')`.
  - Вызов модели обернуть в `threading.Lock`.

- [ ] **Step 4: Запустить тесты: должны пройти.**
  - Команда: `npm.cmd run test:helper`.
  - Ожидаемо: все прошли, тесты `models` не пропущены.

- [ ] **Step 5: Написать `helper/tools/voice_samples.py` и запустить.**
  - Запуск из `helper`: `.venv\Scripts\python.exe tools\voice_samples.py --out ..\voice-samples`.
  - Текст образца: `Hmph! It's not like I learned to talk just for you, baka. ...Okay, maybe a little. Nyah.`
  - Голоса:
    - `af_heart`, `af_alloy`, `af_aoede`, `af_bella`, `af_jessica`, `af_kore`, `af_nicole`, `af_nova`, `af_river`, `af_sarah`, `af_sky`;
    - смеси `af_heart:0.5,af_bella:0.5`, `af_bella:0.6,af_sky:0.4`, `af_heart:0.6,af_nicole:0.4`.
  - Имя файла — спецификация голоса, в которой `:` заменено на `-`, а `,` на `+`, плюс `.wav`.
  - Для каждого голоса печатать: `<spec>: synth <ms> ms, audio <ms> ms, RTF <x.xx>`.
  - Ожидаемо: 14 файлов. Таблицу времени положить в отчёт: она нужна для бюджета задержки.

- [ ] **Step 6: Commit.** Сообщение: `feat: kokoro tts engine and voice samples`.

**После Task 2 (контроллеру):** отдать пользователю путь к `voice-samples/` и попросить выбрать голос (см. «Предварительные условия»).

---

### Task 3: Слух — faster-whisper и `/stt`

**Files:**
- Create:
  - `helper/neko_helper/stt.py`, `helper/tests/test_stt.py`;
  - `helper/tests/fixtures/make-fixtures.ps1`, `helper/tests/fixtures/phrases.txt`;
  - `helper/tests/fixtures/ru-privet.wav`, `helper/tests/fixtures/en-hello.wav`;
  - `helper/tools/stt_bench.py`.
- Modify: `helper/neko_helper/__main__.py` (`load_engines` создаёт `WhisperStt`; ошибка идёт в `errors['stt']`)

**Interfaces:**
- Consumes: `SttEngine`, `SttResult` (Task 1).
- Produces:
```python
def add_cuda_dll_dirs(site_dirs: list[str] | None = None) -> list[str]
    # finds <site>/nvidia/*/bin (None -> site.getsitepackages()), sorted; os.add_dll_directory each;
    # PATH becomes os.pathsep.join(result) + os.pathsep + old PATH. Called at import, before faster_whisper.
def pick_language(probs: list[tuple[str, float]]) -> str   # 'ru' if p(ru) > p(en) else 'en' (missing = 0)
def is_hallucination(text: str) -> bool
def load_whisper(model: str, download_root: str, factory: Callable[..., Any] = WhisperModel) -> tuple[Any, str, str]
    # -> (model, device, model_name)
class WhisperStt:
    device: str; model: str
    def __init__(self, model: str, download_root: str, factory: Callable[..., Any] = WhisperModel) -> None
    def transcribe(self, audio: bytes) -> SttResult
```

**Поведение (на него опираются тесты):**
- **`load_whisper`.**
  - Сначала: `factory(model, device='cuda', compute_type='float16', download_root=..., local_files_only=True)`.
  - Сразу после этого прогрев: `segments, _ = m.transcribe(np.zeros(16000, np.float32), language='en'); list(segments)`. Ошибки cuBLAS/cuDNN всплывают только на первом вызове.
  - Любое исключение на этих шагах:
    1. печатает `[helper] whisper on cuda failed (<err>), falling back to cpu small`;
    2. делает `factory('small', device='cpu', compute_type='int8', download_root=..., local_files_only=True)`;
    3. возвращает `(m, 'cpu', 'small')`.
- **`transcribe`.**
  1. Декодирует: `decode_audio(io.BytesIO(audio), sampling_rate=16000)`. Если не вышло — `ValueError('cannot decode audio')`.
  2. Меньше 1600 сэмплов → `SttResult('', 'en', ms)`.
  3. Язык: `lang = pick_language(model.detect_language(arr)[2])`.
  4. Распознавание: `model.transcribe(arr, language=lang, beam_size=5, vad_filter=True, condition_on_previous_text=False, temperature=0.0)`.
  5. Текст — это `' '.join(s.text.strip() for s in segments).strip()`. Если `is_hallucination` → `''`.
  6. Работа с моделью — под `threading.Lock`. `ms` — время всего вызова.
- **`is_hallucination`.**
  - Нормализация: нижний регистр, без пунктуации, пробелы схлопнуты.
  - `True`, если после нормализации пусто, нет ни одной буквы или строка входит в набор:
    - `продолжение следует`;
    - `субтитры сделал dimatorzok`;
    - `субтитры создавал dimatorzok`;
    - `редактор субтитров асинецкая корректор аегорова`;
    - `thanks for watching`;
    - `thank you for watching`;
    - `спасибо за просмотр`.

- [ ] **Step 1: Тестовые записи.**
  - `phrases.txt` (UTF-8, Write tool), строки вида `file|voice|text`:
    - `ru-privet.wav|Microsoft Irina Desktop|Привет, Мочи! Сколько сейчас времени?`
    - `en-hello.wav|Microsoft Zira Desktop|Hello Mochi, what time is it now?`
  - `make-fixtures.ps1` (только ASCII):
    - читает фразы через `Get-Content -Encoding UTF8`;
    - пишет WAV 16 кГц, 16 бит, моно: `System.Speech.Synthesis.SpeechSynthesizer`, `SetOutputToWaveFile(path, [SpeechAudioFormatInfo]::new(16000, 'Sixteen', 'Mono'))`.
  - Запустить: `powershell -ExecutionPolicy Bypass -File helper\tests\fixtures\make-fixtures.ps1`. Ожидаемо: два WAV по 50–200 КБ.

- [ ] **Step 2: Написать падающие тесты `helper/tests/test_stt.py`.**

  Тесты с моделями используют фикстуру `stt` уровня модуля: `WhisperStt(os.environ.get('NEKO_WHISPER_MODEL', 'medium'), str(ROOT/'resources/whisper'))`. Если папки модели нет — `skip`.

```python
def test_pick_language():
    assert pick_language([('uk', 0.5), ('ru', 0.3), ('en', 0.1)]) == 'ru'
    assert pick_language([('en', 0.6), ('ru', 0.2)]) == 'en'
    assert pick_language([('de', 0.9)]) == 'en'
@pytest.mark.parametrize('text', ['Продолжение следует...', 'Субтитры сделал DimaTorzok', 'Thanks for watching!', '   ', '...'])
def test_hallucinations(text): assert is_hallucination(text)
@pytest.mark.parametrize('text', ['Привет, Мочи', 'Thank you, Mochi.', 'What time is it?'])
def test_real_speech(text): assert not is_hallucination(text)
def test_add_cuda_dll_dirs(tmp_path, monkeypatch):
    # dirs: nvidia/cublas/bin, nvidia/cudnn/bin, nvidia/nvrtc (no bin)
    # result == sorted([cublas/bin, cudnn/bin]); os.environ['PATH'].split(os.pathsep)[:2] == result
def test_add_cuda_dll_dirs_empty(tmp_path): assert add_cuda_dll_dirs([str(tmp_path)]) == []
def test_load_whisper_falls_back_to_cpu():
    # factory raises RuntimeError('cublas64_12.dll not found') for device='cuda'
    # -> (model, 'cpu', 'small'); second call: args[0] == 'small', device 'cpu', compute_type 'int8', local_files_only True
def test_load_whisper_warmup_failure_falls_back():  # cuda model whose transcribe raises -> device 'cpu'
def test_load_whisper_cuda_ok():  # -> (model, 'cuda', 'medium')
@pytest.mark.models
def test_whisper_russian(stt):  # transcribe(ru-privet.wav bytes): language 'ru', 'привет' in text.lower()
@pytest.mark.models
def test_whisper_english(stt):  # en-hello.wav: language 'en', 'hello' in text.lower()
@pytest.mark.models
def test_whisper_webm(stt, tmp_path):  # re-encode ru-privet.wav to webm/opus with av (skip if 'libopus' not in av.codecs_available) -> 'привет'
@pytest.mark.models
def test_whisper_silence(stt):  # 2 s of zeros as 16 kHz WAV -> text == ''
@pytest.mark.models
def test_whisper_garbage(stt):  # b'not audio at all' -> ValueError
@pytest.mark.models
def test_endpoints_with_real_engines(stt):  # spec 11: TestClient(create_app(KokoroTts(...), stt)) (skip if Kokoro files missing)
    # POST /tts {'text': 'Hmph. Fine.', 'voice': 'af_heart', 'speed': 1.0} -> 200, body starts with b'RIFF'
    # POST /stt with ru-privet.wav bytes -> 200, language 'ru', 'привет' in text.lower()
```

- [ ] **Step 3: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd run test:helper`.
  - Ожидаемо: FAIL, `ImportError: neko_helper.stt`.

- [ ] **Step 4: Реализовать `stt.py`** по разделу «Поведение».

- [ ] **Step 5: Запустить тесты: должны пройти.**
  - Команда: `npm.cmd run test:helper`.
  - Ожидаемо: все прошли. Тест webm может быть пропущен, только если в PyAV нет кодека opus. Если пропущен, сказать об этом в отчёте.

- [ ] **Step 6: Замер и выбор модели по умолчанию.**
  - Скрипт `helper/tools/stt_bench.py`:
    - для `small` и `medium` загружает модель через `load_whisper`;
    - каждую запись распознаёт 3 раза;
    - печатает `<model> <device> <fixture>: median <ms> ms "<text>"`.
  - Правило выбора:
    - **`medium`**, если устройство `cuda`, медиана на `ru-privet.wav` не больше 700 мс и обе записи распознаны;
    - иначе **`small`**.
  - Цифры и выбор положить в отчёт. Контроллер передаёт выбор в Task 4 как `voice.whisperModel`.

- [ ] **Step 7: Проверить сервер руками.**
  - Запустить помощника с настоящими путями.
  - `/health` → `stt.ready` = `True`, `device` = `cuda`.
  - Отправить запись: `Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8765/stt -InFile helper\tests\fixtures\ru-privet.wav -ContentType application/octet-stream`. Ожидаемо: в `text` есть «Привет».
  - Остановить сервер.

- [ ] **Step 8: Commit.** Сообщение: `feat: faster-whisper stt engine with cuda fallback`.

---

### Task 4: Main — настройки голоса, запуск помощника, сообщения в облачке

**Files:**
- Create:
  - `src/shared/notices.ts`;
  - `src/main/voice/helper-client.ts` (+`.test.ts`);
  - `src/main/voice/helper-process.ts` (+`.test.ts`);
  - `src/main/voice/voice-service.ts` (+`.test.ts`);
  - `src/main/notice-channel.ts` (+`.test.ts`).
- Modify:
  - `src/shared/types.ts`, `src/shared/settings.ts` (+`settings.test.ts`), `src/shared/ipc.ts`;
  - `config/settings.json`;
  - `src/main/index.ts`, `src/preload/index.ts`;
  - `src/renderer/src/ui/chat-controller.ts`, `src/renderer/src/main.ts`.

**Interfaces:**
- Consumes: HTTP-контракт помощника (Task 1); выбор модели Whisper (отчёт Task 3).
- Produces:
```ts
// types.ts
export interface VoiceSettings { enabled: boolean; port: number; voice: string; speed: number; volume: number; hotkey: string; whisperModel: string; silenceMs: number }
export interface Settings { vrmPath: string; userName: string; ollama: OllamaSettings; voice: VoiceSettings }
export interface SttResult { text: string; language: string; ms: number }
export interface HelperHealth { service: 'neko-helper'; version: number; tts: { ready: boolean; error: string | null }; stt: { ready: boolean; device: string | null; model: string | null; error: string | null } }
export interface Notice { text: string; emotion: Emotion }
export interface VoiceConfig { enabled: boolean; volume: number; silenceMs: number }
// settings.ts — DEFAULT_SETTINGS.voice:
//   { enabled: true, port: 8765, voice: 'af_heart', speed: 1.0, volume: 0.9, hotkey: 'Control+Alt+Space', whisperModel: <Task 3 choice>, silenceMs: 1000 }
// notices.ts (exact copy)
export const NOTICE_NO_VOICE: Notice = { emotion: 'sad', text: "My voice isn't working right now... I'll just type, okay?" };
export const NOTICE_NO_EARS: Notice = { emotion: 'sad', text: "My ears aren't working right now. Type to me instead, dummy." };
export const NOTICE_EARS_WAKING: Notice = { emotion: 'sleepy', text: 'Hold on, my ears are still waking up...' };
export const NOTICE_MIC: Notice = { emotion: 'sad', text: "I can't hear you... Is the microphone allowed in Windows settings?" };
export function noticeHotkeyTaken(hotkey: string): Notice;
//   { emotion: 'annoyed', text: `Something else took ${hotkey}, so I can't listen. Change "hotkey" in config/settings.json, dummy.` }
export const DIDNT_CATCH = "Huh? I didn't catch that. Speak up, dummy.";
// helper-client.ts
export class HelperError extends Error { constructor(readonly status: number, message: string) }
export interface TtsRequest { text: string; voice: string; speed: number }
export interface HelperClient {
  health(): Promise<HelperHealth | null>;   // null: unreachable, not 200, or service !== 'neko-helper'; 1500 ms timeout
  tts(req: TtsRequest, signal: AbortSignal): Promise<Uint8Array>;
  stt(audio: Uint8Array, signal: AbortSignal): Promise<SttResult>;
}
export function createHelperClient(baseUrl: string, fetchFn?: typeof fetch): HelperClient
// helper-process.ts
export interface HelperCommand { command: string; args: string[]; cwd: string }
export function buildHelperCommand(voice: VoiceSettings, root: string): HelperCommand
export function waitForHealth(ping: () => Promise<HelperHealth | null>, opts: { timeoutMs: number; intervalMs: number; exited(): boolean; sleep?(ms: number): Promise<void>; now?(): number }): Promise<HelperHealth | null>
export interface HelperHandle { ready: Promise<HelperHealth | null>; stop(): void }
export function startHelper(voice: VoiceSettings, root: string, client: HelperClient): HelperHandle
// voice-service.ts
export type VoiceStatus = 'disabled' | 'starting' | 'ready' | 'failed';
export class VoiceService {
  constructor(client: HelperClient, settings: VoiceSettings);   // status 'disabled' if !settings.enabled, else 'starting'
  get status(): VoiceStatus; get ttsReady(): boolean; get sttReady(): boolean;
  setHealth(h: HelperHealth | null): void;   // null -> 'failed'; otherwise 'ready' with per-engine flags
  tts(text: string, signal: AbortSignal): Promise<Uint8Array>;   // client.tts({ text, voice: settings.voice, speed: settings.speed })
  stt(audio: Uint8Array, signal: AbortSignal): Promise<SttResult>;
  startupNotice(): Notice | null;   // NOTICE_NO_VOICE when 'failed' or ('ready' && !ttsReady); else null
}
// notice-channel.ts
export function createNoticeChannel(send: (n: Notice) => void): { post(n: Notice): void; setReady(ready: boolean): void }
// ipc.ts: notice 'app:notice' (main->renderer), rendererReady 'app:renderer-ready' (renderer->main), voiceConfig 'voice:config' (invoke)
// preload: onNotice(cb: (n: Notice) => void): () => void; rendererReady(): void; getVoiceConfig(): Promise<VoiceConfig>
// renderer Chat: notice(n: Notice): void   // bubble.show(); setText(n.text); emotion = n.emotion; bubble.finish()
```

**`buildHelperCommand`:**
- `command = join(root, 'helper', '.venv', 'Scripts', 'python.exe')`;
- `cwd = join(root, 'helper')`;
- `args` ровно такие:

  ```ts
  ['-m', 'neko_helper', '--port', String(voice.port),
   '--kokoro-model', join(root, 'resources', 'voice', 'kokoro-v1.0.onnx'),
   '--kokoro-voices', join(root, 'resources', 'voice', 'voices-v1.0.bin'),
   '--whisper-model', voice.whisperModel,
   '--whisper-dir', join(root, 'resources', 'whisper')]
  ```

**`startHelper`:**
1. `client.health()` уже отвечает `neko-helper` → использовать существующий процесс. Печатает `[voice] reusing helper on port N`, `stop` ничего не делает.
2. Нет `command` → `ready` сразу `null`. Печатает `[voice] helper not installed: run  powershell -ExecutionPolicy Bypass -File scripts\setup-voice.ps1`.
3. Иначе:
   - `spawn` с `windowsHide: true` и `stdio: 'pipe'`;
   - каждую строку stdout и stderr печатать с префиксом `[helper] `;
   - `ready = waitForHealth(() => client.health(), { timeoutMs: 90000, intervalMs: 500, exited })`, где `exited` становится `true` по событию `exit` процесса;
   - `stop()` вызывает `child.kill()`, если процесс жив.

- [ ] **Step 1: Написать падающие тесты.**

**`settings.test.ts`:**
- `fills voice defaults when the file has no voice section`: для файла `{"ollama":{"model":"x"}}` результат `.voice` равен `DEFAULT_SETTINGS.voice`.
- `merges a partial voice section`: для `{"voice":{"voice":"af_bella"}}` получается `voice.voice === 'af_bella'` и `voice.port === 8765`.
- `reads a file that starts with a UTF-8 BOM`: файл `'\uFEFF' + '{"ollama":{"model":"x"}}'` даёт `ollama.model === 'x'`, а не значения по умолчанию.

**`helper-client.test.ts`** (фейковый `fetch` запоминает `url` и `init`):
- `health returns the body of a neko helper`: URL `http://127.0.0.1:8765/health`.
- `health returns null for another service`: тело `{service:'other'}`.
- `health returns null when fetch rejects`.
- `tts posts json and returns the wav bytes`:
  - метод POST на `/tts`, `content-type: application/json`;
  - тело `{"text":"Hi.","voice":"af_heart","speed":1}`;
  - результат — `Uint8Array`, равный байтам ответа;
  - в `fetch` передан тот же `signal`.
- `tts throws HelperError with the server message`: ответ 400 с `{"error":"unknown voice: x"}` → `HelperError`, `status === 400`, `message === 'unknown voice: x'`.
- `stt posts raw bytes`: `content-type: application/octet-stream`, тело — те же байты, ответ — разобранный JSON.

**`helper-process.test.ts`:**
- `builds the helper command`: результат для `root = 'C:\\app'` совпадает с описанием в блоке `buildHelperCommand` выше.
- `waitForHealth resolves when the helper answers`: `ping` возвращает `null`, `null`, затем health → результат health, `ping` вызван 3 раза.
- `waitForHealth gives up after the timeout`:
  - фейковые часы: `sleep` сдвигает `now`;
  - `ping` всегда возвращает `null`;
  - `timeoutMs` 2000, `intervalMs` 500 → `null`.
- `waitForHealth stops when the process exited`: `exited()` возвращает `true` → `null`, `ping` после этого больше не вызывается.

**`voice-service.test.ts`:**
- `starts as starting and becomes ready`: обе части готовы → `status` `'ready'`, `ttsReady` и `sttReady` равны `true`, `startupNotice()` равен `null`.
- `failed helper`: `setHealth(null)` → `'failed'`, обе части не готовы, `startupNotice()` равен `NOTICE_NO_VOICE`.
- `tts not ready`: health с `tts.ready: false` → `ttsReady` равен `false`, `startupNotice()` равен `NOTICE_NO_VOICE`.
- `disabled`: при `enabled: false` → `status` `'disabled'`, `startupNotice()` равен `null`.
- `tts uses the configured voice and speed`: вызывается `client.tts({ text, voice: 'af_bella', speed: 1.1 })`.

**`notice-channel.test.ts`:**
- `queues until ready`: два `post`, затем `setReady(true)` → оба отправлены по порядку.
- `sends immediately when ready`.
- `queues again after setReady(false)`.
- `keeps only the last 3 queued`.

- [ ] **Step 2: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd test`.
  - Ожидаемо: FAIL, нет модулей.

- [ ] **Step 3: Реализовать модули.**
  - `loadSettings`:
    - перед `JSON.parse` убирает ведущий `\uFEFF`;
    - вложенные разделы `ollama` и `voice` сливает с умолчаниями так же, как сейчас `ollama`.
  - В `config/settings.json` добавить раздел `voice` со значениями по умолчанию.

- [ ] **Step 4: Склейка.**
  - **`src/main/index.ts`:**
    1. Создаёт `voice = new VoiceService(createHelperClient(\`http://127.0.0.1:${port}\`), settings.voice)`.
    2. Если `enabled`: вызывает `startHelper(...)`, затем `ready.then(h => { voice.setHealth(h); ... })`.
       - Печатает `[voice] helper: tts <ok|error>, stt <device>/<model>|<error>`.
       - Если `voice.startupNotice()` вернул сообщение, отправляет его в `notices.post`.
    3. На `app.on('will-quit')` вызывает `helper.stop()`.
    4. Сообщения: `notices = createNoticeChannel(n => win.webContents.send(IPC.notice, n))`.
       - `ipcMain.on(IPC.rendererReady)` → `notices.setReady(true)`.
       - `win.webContents.on('did-start-loading')` → `notices.setReady(false)`.
    5. `ipcMain.handle(IPC.voiceConfig)` возвращает `{ enabled, volume, silenceMs }`.
  - **Renderer:**
    - добавить `chat.notice`;
    - в `main.ts` подписаться через `window.neko.onNotice(n => chat.notice(n))`;
    - после `createChat` вызвать `window.neko.rendererReady()`.

- [ ] **Step 5: Тесты и сборка.**
  - Команды: `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`.
  - Ожидаемо: всё зелёное.

- [ ] **Step 6: Проверка руками.**
  1. `npm.cmd run dev`: не позже чем через 30 с в консоли `[voice] helper: tts ok, stt cuda/<model>`. Чат текстом работает.
  2. Временно переименовать `helper\.venv`:
     - при запуске в облачке `NOTICE_NO_VOICE`, в консоли подсказка про `setup-voice.ps1`;
     - чат текстом работает;
     - вернуть имя.
  3. Quit → `Test-NetConnection 127.0.0.1 -Port 8765` возвращает `TcpTestSucceeded : False`: помощник остановлен.

- [ ] **Step 7: Commit.** Сообщение: `feat: start voice helper from main, voice settings, bubble notices`.

---

### Task 5: Текст для речи

**Files:**
- Create: `src/main/voice/sentences.ts` (+`.test.ts`), `src/main/voice/speakable.ts` (+`.test.ts`)
- Modify: `config/character.md`, `src/main/brain/character.ts` (+`character.test.ts`)

**Interfaces:**
- Produces:
```ts
export const MAX_SENTENCE_CHARS = 180;
export class SentenceSplitter { push(delta: string): string[]; end(): string[] }   // trimmed, non-empty pieces
export function speakableText(sentence: string): string   // '' = nothing to say
```

**Правила `SentenceSplitter`:**
- **Граница предложения** — серия `.`, `!`, `?`, `…`, после которой могут идти закрывающие `"`, `'`, `)`, `]`, а затем пробельный символ. `\n` — тоже граница.
- **Не граница** — точка после `Mr`, `Mrs`, `Ms`, `Dr`, `St`, `vs`, `e.g`, `i.e` (регистр не важен, слово стоит в начале или после пробела).
- **Длинный кусок.** Если буфер без границы длиннее `MAX_SENTENCE_CHARS`, режем в пределах лимита, в порядке предпочтения:
  1. по последней `, `, `; ` или ` - `;
  2. иначе по последнему пробелу;
  3. иначе ровно по лимиту.

**Правила `speakableText`** (применяются по порядку):
1. Удалить теги эмоций `[neutral|happy|annoyed|embarrassed|sad|surprised|sleepy]` в любом месте строки.
2. Удалить `*…*` вместе с содержимым (`/\*[^*]*\*/g`), затем все оставшиеся `*`.
3. Удалить кириллицу: `/[\u0400-\u04FF]+/g`.
4. Нормализовать мяуканье: `/\bnya+h?~*/gi` заменить на `nyah`. Если совпадение начиналось с `N`, писать `Nyah`.
5. Удалить всё, что не подходит под `[\p{L}\p{N}\s.,!?'"’\-:;()…%&+/]`. Это убирает эмодзи, `~`, `#` и обратные кавычки.
6. Удалить пустые пары `""`, `''`, `()`. Схлопнуть пробелы. Убрать пробел перед `,.!?`. Срезать в начале символы `[\s,;:.!?…-]`, а в конце пробелы.
7. Если не осталось ни одной `[A-Za-z0-9]`, вернуть `''`.

- [ ] **Step 1: Написать падающие тесты.**

**`sentences.test.ts`** (`push` → ожидаемый результат, затем `end` → ожидаемый результат):

| Вход `push` | `push` возвращает | `end()` возвращает |
|---|---|---|
| `"Hmph. Fine, I'll help."` | `['Hmph.']` | `["Fine, I'll help."]` |
| `'Wait... what?! No way.'` | `['Wait...', 'what?!']` | `['No way.']` |
| `'"Baka!" she said. Ok.'` | `['"Baka!"', 'she said.']` | `['Ok.']` |
| `'Use version 3.5 now. Ok'` | `['Use version 3.5 now.']` | `['Ok']` |
| `'Ask Dr. Neko. Now.'` | `['Ask Dr. Neko.']` | `['Now.']` |
| `'Line one\nLine two'` | `['Line one']` | `['Line two']` |

Ещё три теста:
- **Поток кусками.** `push('Hel')` → `[]`; `push('lo there. How')` → `['Hello there.']`; `push(' are you?')` → `[]`; `end()` → `['How are you?']`.
- **Длинная фраза.**
  - Вход: `long = Array.from({ length: 40 }, (_, i) => \`word${i}\`).join(', ')`.
  - Каждый кусок не длиннее 180 символов.
  - Первый кусок оканчивается на `,`.
  - Все куски `push` и `end`, склеенные через `' '`, дают ровно `long`.
- **Пустой поток.** `end()` без текста → `[]`.

**`speakable.test.ts`** (вход → выход):

| Вход | Выход |
|---|---|
| `'[happy] Fine.'` | `'Fine.'` |
| `'Fine, *swishes tail* whatever.'` | `'Fine, whatever.'` |
| `'Привет, dummy!'` | `'dummy!'` |
| `'You said "Привет" again.'` | `'You said again.'` |
| `'Good job, nya~'` | `'Good job, nyah'` |
| `'Nyaaa~! Hmph.'` | `'Nyah! Hmph.'` |
| `'Nice 😺 job ✨'` | `'Nice job'` |
| `'**Bold** and \`code\`'` | `'Bold and code'` |
| `'...Okay, maybe.'` | `'Okay, maybe.'` |
| `'It costs 5% & more.'` | `'It costs 5% & more.'` |
| `'Привет!'` | `''` |
| `'...'` | `''` |
| `'   '` | `''` |

**`character.test.ts`:** системный промпт содержит строку `- Never write Cyrillic letters or Russian words, not even to quote the user.`

- [ ] **Step 2: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd test`.
  - Ожидаемо: FAIL.

- [ ] **Step 3: Реализовать.**
  - Добавить правило в `buildSystemPrompt` сразу после правила про английский.
  - В `config/character.md` (Write/Edit) заменить пример с «Привет! Как дела?» на такой:

    ```
    User: Слушай, а ты умеешь готовить?
    Mochi: [annoyed] Cook? Me? I'm a cat, dummy, I only eat. ...Fine, I'll tell you a recipe if you're that hopeless.
    ```

    Старый пример дословно совпадал с тестовой фразой 4 в `scripts/compare-models.ts`.

- [ ] **Step 4: Запустить тесты: должны пройти.**
  - Команда: `npm.cmd test`.
  - Ожидаемо: PASS.

- [ ] **Step 5: Проверить английский на живой модели.**
  - Команда: `npx.cmd tsx scripts/compare-models.ts ornith-1.5:9b`.
  - Ожидаемо: `SUMMARY ... tag 5/5, english 5/5`.
  - Если `english` меньше 5/5, приложить ответы к отчёту. Речь всё равно защищена `speakableText`, но контроллеру нужно об этом знать.

- [ ] **Step 6: Commit.** Сообщение: `feat: sentence splitter and speakable text; english-only prompt rule`.

---

### Task 6: Конвейер речи и ходы разговора

**Files:**
- Create: `src/main/voice/speech-pipeline.ts` (+`.test.ts`), `src/main/brain/turns.ts` (+`.test.ts`)
- Modify:
  - `src/main/brain/conversation.ts` (+`conversation.test.ts`), `src/main/brain/brain-ipc.ts`;
  - `src/shared/types.ts`, `src/shared/ipc.ts`;
  - `src/main/overlay/overlay-window.ts`, `src/main/index.ts`, `src/preload/index.ts`;
  - `src/renderer/src/ui/chat-controller.ts`.

**Interfaces:**
- Consumes:
  - `SentenceSplitter`, `speakableText` (Task 5);
  - `VoiceService`, `DIDNT_CATCH`, `SttResult` (Task 4);
  - `Conversation.send` (план 1).
- Produces:
```ts
// types.ts
export type SpeechEvent = { type: 'audio'; seq: number; wav: Uint8Array } | { type: 'speech-end'; count: number };
export type ReplyEvent = (ConversationEvent | SpeechEvent) & { requestId: number };
// speech-pipeline.ts
export type Synthesize = (text: string, signal: AbortSignal) => Promise<Uint8Array>;
export interface SpeechPipelineOptions {
  synthesize: Synthesize; canSpeak(): boolean; signal: AbortSignal;
  onAudio(seq: number, wav: Uint8Array): void; onEnd(count: number): void; onError?(err: unknown, sentence: string): void;
}
export class SpeechPipeline { constructor(opts: SpeechPipelineOptions); push(delta: string): void; end(): void }
// conversation.ts
cancel(): void   // aborts the running turn, if any
// turns.ts
export type TurnInput = { text: string } | { audio: Uint8Array };
export interface TurnVoice { readonly ttsReady: boolean; tts: Synthesize; stt(audio: Uint8Array, signal: AbortSignal): Promise<SttResult> }
export interface TurnRunnerDeps {
  conversation: { send(text: string): AsyncIterable<ConversationEvent>; cancel(): void };
  voice: TurnVoice; isMuted(): boolean; emit(e: ReplyEvent): void; log?(line: string): void;
}
export class TurnRunner { constructor(deps: TurnRunnerDeps); start(input: TurnInput): number; interrupt(): void }
// ipc.ts: voiceSend 'voice:send' (invoke Uint8Array -> number), interrupt 'brain:interrupt' (send), voiceMuted 'voice:muted' (main->renderer boolean)
// preload: sendVoice(audio: Uint8Array): Promise<number>; interrupt(): void; onVoiceMuted(cb: (muted: boolean) => void): () => void
// overlay-window.ts: OverlayOptions.menuItems?: () => Electron.MenuItemConstructorOptions[]   // shown above Quit
```

**Правила `SpeechPipeline`:**
- Текст из `push` проходит через `SentenceSplitter` и `speakableText`. Пустой результат пропускается.
- Синтез строго по одному: следующий начинается, только когда закончился предыдущий. `seq` получают только удачные куски: 0, 1, 2…
- Перед каждым синтезом проверяется `canSpeak()`. Если `false`, предложение пропускается.
- Ошибка синтеза вызывает `onError` и пропускает предложение.
- После `end()`, когда последний синтез завершился, вызывается `onEnd(count)` ровно один раз.
- После `signal.abort()` не вызываются ни `onAudio`, ни `onEnd`.

**Правила `TurnRunner`:**
1. **`start`.**
   - Пустой текст или пустое аудио → возвращает 0 и ничего не прерывает.
   - Иначе прерывает предыдущий ход (его `AbortController` отменяет и STT/TTS в полёте) и возвращает новый id: предыдущий + 1.
2. **Текстовый ход.**
   - События `conversation.send` уходят как есть, с `requestId`.
   - Дельты `text` дополнительно идут в `pipeline.push`.
   - На `done` или `error` вызывается `pipeline.end()`.
3. **Голосовой ход.** Сначала `voice.stt(audio, signal)`, в лог `[voice] heard (<lang>, <ms> ms): "<text>"`. Дальше:
   - **непустой текст** → обычный ход с этим текстом;
   - **пустой текст** → события `{emotion:'annoyed'}`, `{text: DIDNT_CATCH}`, `{done, text: DIDNT_CATCH}`, а `DIDNT_CATCH` уходит в конвейер речи;
   - **ошибка STT** → `{type:'error', message: \`Something went wrong with my ears... (${msg})\`}`.
4. **`speech-end`.** Ровно одно событие на непрерванный ход. Оно всегда последнее, после `done` или `error`. `count` — число событий `audio` этого хода.
5. **Когда можно говорить:** `canSpeak = () => voice.ttsReady && !isMuted()`. Синтез: `voice.tts`.
   - Каждый удачный кусок пишется в `log` как `[voice] tts #<seq> <ms> ms: "<sentence>"`.
   - Ошибка пишется как `[voice] tts failed: <msg>`.
6. **Прерванный ход** (новый `start` или `interrupt`) больше ничего не отправляет. `signal` проверяется перед каждым `emit`.
7. **`interrupt()`** прерывает текущий ход и вызывает `conversation.cancel()`.

- [ ] **Step 1: Написать падающие тесты.**
  - Фейковый разговор — генератор, которым управляют отложенные промисы.
  - Фейковый TTS отвечает `new Uint8Array([n])`.

**`speech-pipeline.test.ts`:**
- `synthesizes sentences in order, one at a time`: `onAudio` получает `seq` 0, 1, 2, затем `onEnd(3)`. Второй синтез начинается только после завершения первого.
- `skips sentences with nothing to say`: предложение `'Привет!'` в синтез не попадает и в `count` не входит.
- `skips a failed sentence`: второе из трёх падает → `onError` вызван, `seq` 0 и 1, `onEnd(2)`.
- `does not speak when canSpeak is false`: синтез ни разу не вызван, после `end()` → `onEnd(0)`.
- `stops on abort`: abort во время синтеза → ни `onAudio`, ни `onEnd`.
- `empty reply ends with zero`: `end()` без текста → `onEnd(0)`.

**`turns.test.ts`:**
- `text turn emits reply events, then audio, then speech-end last`:
  - `start({text:'hi'})` возвращает 1;
  - все события с `requestId` 1;
  - последнее событие — `{type:'speech-end', count: <число audio>}`, и оно идёт после `done`.
- `blank text starts nothing`: `start({text:'  '})` возвращает 0, событий нет.
- `a new turn silences the old one`: после `start` №2 событий с `requestId` 1 больше нет, включая `audio` и `speech-end`.
- `interrupt aborts the turn`: `conversation.cancel` вызван, дальше событий нет, `speech-end` нет.
- `tts failure still ends the speech`: TTS падает на каждом предложении → `done` и `speech-end {count: 0}` приходят.
- `muted or tts not ready: no audio`: `speech-end {count: 0}` сразу после `done`, TTS ни разу не вызван.
- `conversation error ends with error then speech-end`.
- `voice turn sends the transcript to the conversation`: STT возвращает `{text:'привет', language:'ru'}` → вызван `conversation.send('привет')`.
- `voice turn with nothing heard answers DIDNT_CATCH`: события emotion `annoyed`, text `DIDNT_CATCH`, `done`, затем `speech-end`. `conversation.send` не вызван.
- `voice turn with failing stt emits an error`: сообщение начинается с `Something went wrong with my ears...`, затем `speech-end {count:0}`.
- `interrupt during stt`: сигнал, переданный в STT, отменён, событий нет.

**`conversation.test.ts`:** `cancel stops the running turn`. После `cancel()` генератор завершается без `done`, а в истории нет ответа ассистента.

- [ ] **Step 2: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd test`.
  - Ожидаемо: FAIL.

- [ ] **Step 3: Реализовать `SpeechPipeline`, `TurnRunner` и `Conversation.cancel`.**

- [ ] **Step 4: Склейка.**
  - **`brain-ipc.ts`** принимает `TurnRunner`:
    - `handle(brainSend, text)` → `runner.start({text})`, если `text` — строка, иначе 0;
    - `handle(voiceSend, audio)` → `runner.start({audio})`, только если `audio` — `Uint8Array` длиной от 1 до 10 МиБ, иначе 0;
    - `on(interrupt)` → `runner.interrupt()`;
    - `emit` отправляет событие в окно с той же защитой `isDestroyed`, что сейчас.
  - **`index.ts`:**
    - `let muted = false`;
    - `log` для `TurnRunner` пишет в `console.log`;
    - если `voice.enabled`, `menuItems` возвращает `[{ label: 'Mute voice', type: 'checkbox', checked: muted, click: () => { muted = !muted; win.webContents.send(IPC.voiceMuted, muted); } }, { type: 'separator' }]`.
  - **`chat-controller.ts`:** события `audio` и `speech-end` пока игнорируются (до Task 7).

- [ ] **Step 5: Тесты и сборка.**
  - Команды: `npm.cmd test`, `npm.cmd run typecheck`.
  - Ожидаемо: PASS.

- [ ] **Step 6: Проверка руками.**
  - `npm.cmd run dev`, написать «Tell me about yourself.».
  - В консоли main строки `[voice] tts #<seq> <ms> ms: "<sentence>"`. Облачко ведёт себя как раньше.
  - Правый клик: есть пункт «Mute voice» с галочкой.

- [ ] **Step 7: Commit.** Сообщение: `feat: speech pipeline and turn runner (text and voice turns)`.

---

### Task 7: Воспроизведение и губы

**Files:**
- Create:
  - `src/renderer/src/voice/playback-plan.ts` (+`.test.ts`);
  - `src/renderer/src/voice/player.ts`;
  - `src/renderer/src/voice/mouth.ts` (+`.test.ts`).
- Modify:
  - `src/renderer/src/scene/expressions.ts` (+`expressions.test.ts`);
  - `src/renderer/src/ui/reply-gate.ts` (+`reply-gate.test.ts`);
  - `src/renderer/src/ui/bubble.ts`, `src/renderer/src/ui/chat-controller.ts`, `src/renderer/src/main.ts`;
  - `src/main/overlay/overlay-window.ts`.

**Interfaces:**
- Consumes: `SpeechEvent`, `VoiceConfig`, `Notice`, `window.neko.interrupt`, `onVoiceMuted`, `getVoiceConfig` (Tasks 4, 6).
- Produces:
```ts
// playback-plan.ts
export type PlanStep<T> = { kind: 'item'; item: T } | { kind: 'wait' } | { kind: 'done' };
export class PlaybackPlan<T> { add(seq: number, item: T | null): void; end(count: number): void; next(): PlanStep<T>; reset(): void }
//   null item = chunk failed to decode: skipped. 'done' only after end(count) and all `count` seqs consumed.
// mouth.ts
export const MOUTH_FLOOR = 0.02, MOUTH_FULL = 0.2, MOUTH_MAX = 0.8;
export function levelToMouth(rms: number): number   // clamp((rms - FLOOR) / (FULL - FLOOR), 0, 1) * MAX
export class MouthFollower { update(level: number, dt: number): number }
//   target = levelToMouth(level); rising: k = min(1, 25 * dt), falling: k = min(1, 10 * dt)
// expressions.ts
export function disableMouthOverrides(manager: { getExpression(name: string): { overrideMouth: string } | null }, names: Iterable<string>): void
// reply-gate.ts
cancel(): void   // drop the current turn: accept() returns [] until the next beginSubmit
// bubble.ts
finishAfter(ms: number): void   // hide `ms` after now (replaces any pending hide)
// player.ts
export class SpeechPlayer {
  constructor(volume: number);
  enqueue(seq: number, wav: Uint8Array): void; end(count: number): void; stop(): void;
  onIdle(cb: () => void): void;    // the turn's audio finished (after end) or stop() was called
  onStart(cb: () => void): void;   // the first chunk of a turn started playing
  level(): number;                 // RMS of what is playing now, 0 when silent
  setVolume(v: number): void;
}
// chat-controller.ts
export const SPEECH_TAIL_MS = 1500;
export interface Chat {
  open(): void; update(dt: number): void; notice(n: Notice): void; interrupt(): void;
  submit(start: () => Promise<number>, opts?: { measureFrom?: number; label?: string }): void;
}
export interface ChatDeps { vrm; camera; root; setWindowForced(on: boolean): void; voice: VoiceConfig }
```

**Как устроен `SpeechPlayer` (без тестов, проверка руками):**
- Цепочка: `AudioContext` → `GainNode(volume)` → `AnalyserNode` (`fftSize` 1024) → `destination`.
- `enqueue` декодирует через `ctx.decodeAudioData` копию байтов. В `plan.add` идёт `AudioBuffer`, а при ошибке декодирования — `null`.
- Проигрывание: если ничего не играет, взять `plan.next()`:
  - `item` → `AudioBufferSourceNode.start()`, по событию `ended` — снова `plan.next()`;
  - `done` → вызвать `onIdle`.
- `stop()`:
  - останавливает текущий источник и делает `plan.reset()`;
  - увеличивает номер хода, чтобы поздние декодирования старого хода выбрасывались;
  - вызывает `onIdle`.
- `level()` — RMS из `getFloatTimeDomainData`, пока что-то играет.

**Правила `chat-controller`:**
- **`submit(start, opts)`:**
  - `speechPending = false`, `player.stop()`;
  - облачко с «…», лицо нейтральное;
  - `gate.beginSubmit()`, затем `start()`, затем `gate.resolve(...)`.
  - Текстовое поле: `submit(() => window.neko.sendMessage(text), { measureFrom: performance.now(), label: 'send' })`.
- **`audio`** → `player.enqueue(seq, wav)`.
- **`done`:** облачко больше не прячется сразу. Если ответ пустой, «…» снимается, как раньше.
- **`speech-end`:**
  - `count === 0` → `bubble.finish()` (задержка по длине текста);
  - иначе `speechPending = true` и `player.end(count)`.
- **`player.onIdle`:** если `speechPending` → `speechPending = false` и `bubble.finishAfter(SPEECH_TAIL_MS)`.
- **`error`:** `speechPending = false`, `player.stop()`, текст ошибки, грустное лицо, `bubble.finish()`.
- **`interrupt()`:** `speechPending = false`, `player.stop()`, `bubble.hideNow()`, `gate.cancel()`, `window.neko.interrupt()`.
- **`onVoiceMuted(true)`** → `player.stop()`.
- **`player.onStart`** для хода с `measureFrom` печатает один раз: `[voice] first sound <ms> ms after <label>`.
- **Губы.** В `update(dt)` после эмоций: `manager.setValue('aa', mouth.update(player.level(), dt))`.
- **При создании** вызвать `disableMouthOverrides(vrm.expressionManager, EMOTION_KEYS)`. Тогда `happy`, `sad` и `surprised` не глушат `aa`.

Прочее:
- `overlay-window.ts`: в `webPreferences` добавить `autoplayPolicy: 'no-user-gesture-required'`.
- `main.ts`: перед `createChat` вызвать `await window.neko.getVoiceConfig()`.

- [ ] **Step 1: Написать падающие тесты.**

**`playback-plan.test.ts`:**
- `plays in seq order when chunks arrive out of order`:
  - `add(1,'b')` → `wait`;
  - `add(0,'a')` → `item 'a'`, затем `item 'b'`, затем `wait`;
  - `end(2)` → `done`.
- `skips chunks that failed to decode`: `add(0,null)`, `add(1,'b')`, `end(2)` → `item 'b'`, затем `done`.
- `done only after end and all consumed`: `end(1)` → `wait`; `add(0,'a')` → `item 'a'`, затем `done`.
- `reset forgets everything`: после `reset()`, `add(0,'x')` и `end(1)` → `item 'x'`, затем `done`.

**`mouth.test.ts`:**
- `levelToMouth`:
  - `0` → `0`;
  - `0.02` → `0`;
  - `0.11` → `toBeCloseTo(0.4)`;
  - `0.2` → `0.8`;
  - `1` → `0.8`.
- `opens fast`: при 60 кадрах в секунду и уровне 1 рот через 6 кадров не меньше `0.6`.
- `closes slower`: от `0.8` при уровне 0 через 6 кадров значение не меньше `0.2`.
- `stays within [0, MOUTH_MAX]`: при случайных уровнях и случайных `dt` от 0 до 0.1.

**`expressions.test.ts`:** `disableMouthOverrides sets overrideMouth to none`.
- Фейковый менеджер с выражениями `happy`, `sad` (оба `'blend'`) и `aa`.
- Вызов для `['happy', 'sad', 'missing']`: `happy` и `sad` получают `'none'`, `aa` не тронут, отсутствующее имя игнорируется.

**`reply-gate.test.ts`:** `cancel drops the current turn`.
- `beginSubmit` → `resolve(t, 5)` → `cancel()`: `accept({requestId:5,...})` возвращает `[]`.
- Затем новый `beginSubmit` и `resolve(t2, 6)`: событие хода 6 проходит.

- [ ] **Step 2: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd test`.
  - Ожидаемо: FAIL.

- [ ] **Step 3: Реализовать модули и склейку** по правилам выше.

- [ ] **Step 4: Тесты, проверка типов и сборка.**
  - Команды: `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`.
  - Ожидаемо: всё зелёное.

- [ ] **Step 5: Проверка руками** (`npm.cmd run dev`).
  1. Написать «Tell me a short story about a fish.»:
     - голос слышен, рот открывается на словах и закрывается в паузах;
     - облачко исчезает примерно через 1,5 с после конца голоса;
     - в консоли `[voice] first sound <ms> ms after send`.
  2. Включить «Mute voice» прямо во время речи → звук обрывается сразу, облачко скоро прячется. Выключить → следующий ответ снова звучит.
  3. Отправить второе сообщение, пока она говорит → старый голос обрывается сразу, звучит только новый ответ.
  4. Сделать снимок экрана с открытым ртом и приложить к отчёту.

- [ ] **Step 6: Commit.** Сообщение: `feat: speak replies with lip sync; bubble waits for the voice`.

---

### Task 8: Слух — горячая клавиша, микрофон, детектор тишины

**Files:**
- Create:
  - `src/main/voice/hotkey.ts` (+`.test.ts`), `src/main/permissions.ts` (+`.test.ts`);
  - `src/renderer/src/voice/vad.ts` (+`.test.ts`), `src/renderer/src/voice/recorder.ts`;
  - `src/renderer/src/voice/voice-input.ts` (+`.test.ts`);
  - `src/renderer/src/ui/listen-badge.ts`.
- Modify:
  - `src/main/index.ts`, `src/shared/ipc.ts`, `src/preload/index.ts`;
  - `src/renderer/src/main.ts`, `src/renderer/index.html`.

**Interfaces:**
- Consumes:
  - `VoiceService.status/sttReady`, `NOTICE_*`, `noticeHotkeyTaken` (Task 4);
  - `window.neko.sendVoice` (Task 6);
  - `chat.submit/interrupt/notice` (Task 7).
- Produces:
```ts
// hotkey.ts
export type HotkeyAction = 'listen' | 'waking' | 'no-ears' | 'ignore';
export function hotkeyAction(status: VoiceStatus, sttReady: boolean): HotkeyAction
//   'disabled' -> 'ignore'; 'starting' -> 'waking'; 'ready' && sttReady -> 'listen'; otherwise 'no-ears'
export function registerVoiceHotkey(accelerator: string, onPress: () => void): boolean   // globalShortcut.register
// permissions.ts
export function isAllowedPermission(permission: string, mediaTypes: readonly string[] | undefined, fromOverlay: boolean): boolean
//   true only for fromOverlay && permission === 'media' && mediaTypes non-empty && every type === 'audio'
// ipc.ts: voiceHotkey 'voice:hotkey' (main->renderer); preload: onVoiceHotkey(cb: () => void): () => void
// vad.ts
export interface VadOptions { silenceMs: number; noSpeechMs?: number; maxMs?: number; calibrationMs?: number; minSpeechMs?: number }
//   defaults: noSpeechMs 6000, maxMs 30000, calibrationMs 300, minSpeechMs 150
export type VadState = 'waiting' | 'speaking' | 'speech-end' | 'no-speech';
export class EnergyVad { constructor(opts: VadOptions); push(rms: number, dtMs: number): VadState; get lastVoiceAtMs(): number }
// voice-input.ts
export interface Recording { audio: Uint8Array; speechEndAt: number }   // speechEndAt: performance.now() clock
export interface Recorder {
  start(onEnd: (reason: 'speech-end' | 'no-speech') => void): Promise<void>;   // rejects if no mic / denied
  stop(): Promise<Recording | null>;   // null: nothing usable (no speech detected)
  cancel(): void;
}
export interface VoiceInputDeps { recorder: Recorder; beforeListen(): void; submit(rec: Recording): void; notice(n: Notice): void; onListening(on: boolean): void; now?(): number }
export class VoiceInput { constructor(deps: VoiceInputDeps); toggle(): Promise<void>; get state(): 'idle' | 'starting' | 'listening' | 'stopping' }
// recorder.ts
export class MicRecorder implements Recorder { constructor(opts: { silenceMs: number }) }
// listen-badge.ts
export class ListenBadge { constructor(root: HTMLElement); set(on: boolean): void }   // text 'listening…'
```

**Алгоритм `EnergyVad`.** Время считается суммой `dtMs`, `rms` — уровень кадра.
1. **Калибровка.** Пока время меньше `calibrationMs`, запоминаем минимальный `rms` (`floor`) и возвращаем `'waiting'`.
2. **Порог.** После калибровки `threshold = max(0.01, floor * 3)`.
3. **Начало речи.**
   - Кадр с `rms > threshold` — голосовой: его длительность добавляется в счётчик речи, а `lastVoiceAtMs` становится концом этого кадра.
   - Когда счётчик речи достигает `minSpeechMs`, состояние становится `'speaking'`.
4. **Конец речи.**
   - В состоянии `'speaking'` кадр с `rms < threshold * 0.7` добавляет время к счётчику тишины. Любой голосовой кадр обнуляет этот счётчик.
   - Тишина не короче `silenceMs` → `'speech-end'`.
5. **Без речи.** Если `'speaking'` не наступило до `noSpeechMs` → `'no-speech'`.
6. **Предел длины.** Общее время не меньше `maxMs` → `'speech-end'`.
7. **Конечные состояния.** После `'speech-end'` или `'no-speech'` любой `push` возвращает то же самое.

**Правила `VoiceInput`:**
- **Повторы.** Нажатие в пределах 300 мс от предыдущего принятого игнорируется. В состояниях `starting` и `stopping` нажатия тоже игнорируются.
- **Из `idle`:**
  1. `beforeListen()`, состояние `starting`, `recorder.start(onEnd)`.
  2. Успех → `listening`, `onListening(true)`.
  3. Отказ → `notice(NOTICE_MIC)`, `onListening(false)`, `idle`.
- **Из `listening`** по нажатию или `onEnd('speech-end')`:
  1. `stopping`, `await recorder.stop()`.
  2. `onListening(false)`, `idle`.
  3. Если запись не `null` → `submit(rec)`.
- **`onEnd('no-speech')`:** `recorder.cancel()`, `onListening(false)`, `idle`. Без `submit` и без сообщения.

**Как устроен `MicRecorder` (без тестов, проверка руками):**
- Микрофон: `getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`.
- Запись: `MediaRecorder` с `mimeType: 'audio/webm;codecs=opus'`, `start(250)`.
- Анализ: `AudioContext` → `MediaStreamSource` → `AnalyserNode`. Каждые 30 мс RMS уходит в `EnergyVad.push`, конечное состояние вызывает `onEnd` один раз.
- `stop()`:
  - ждёт событие `stop` у `MediaRecorder`;
  - собирает `Blob` в `Uint8Array`;
  - `speechEndAt = startPerf + vad.lastVoiceAtMs`;
  - освобождает дорожки и закрывает контекст.
- Если `'speaking'` так и не было, `stop()` возвращает `null`.

**Склейка:**
- **`index.ts`, разрешения:**
  - `setPermissionRequestHandler((wc, p, cb, details) => cb(isAllowedPermission(p, (details as { mediaTypes?: string[] }).mediaTypes, wc === win.webContents)))`.
  - `setPermissionCheckHandler((wc, p) => p === 'media' && wc === win.webContents)`.
  - Временное «deny-all» из плана 1 заменить этим.
- **`index.ts`, горячая клавиша** `registerVoiceHotkey(settings.voice.hotkey, ...)`, если `voice.enabled`. По нажатию — результат `hotkeyAction`:
  - `listen` → `win.webContents.send(IPC.voiceHotkey)`;
  - `waking` → `notices.post(NOTICE_EARS_WAKING)`;
  - `no-ears` → `notices.post(NOTICE_NO_EARS)`.

  Если регистрация не удалась → `notices.post(noticeHotkeyTaken(hotkey))`. На `will-quit` вызвать `globalShortcut.unregisterAll()`.
- **`main.ts`:**
  - создаёт `new VoiceInput({ recorder: new MicRecorder({ silenceMs }), beforeListen: () => chat.interrupt(), submit: (rec) => chat.submit(() => window.neko.sendVoice(rec.audio), { measureFrom: rec.speechEndAt, label: 'end of speech' }), notice: (n) => chat.notice(n), onListening: (on) => badge.set(on) })`;
  - подписывается: `window.neko.onVoiceHotkey(() => void voiceInput.toggle())`.
- **`index.html`, стили значка:**
  - `.listen-badge`: `position: fixed; left: 50%; bottom: 12px; transform: translateX(-50%); padding: 6px 12px; border-radius: 999px; background: rgba(20,20,24,.82); color: #fff; font: 13px sans-serif; pointer-events: none`;
  - красная пульсирующая точка через `::before`;
  - `[hidden] { display: none }`.

- [ ] **Step 1: Написать падающие тесты.**

**`hotkey.test.ts`:** пять случаев из комментария к `hotkeyAction`. Отдельно `ready` + `!sttReady` → `'no-ears'` и `'failed'` → `'no-ears'`.

**`permissions.test.ts`:**
- `('media', ['audio'], true)` → `true`;
- `('media', ['audio', 'video'], true)` → `false`;
- `('media', [], true)` → `false`;
- `('media', undefined, true)` → `false`;
- `('notifications', ['audio'], true)` → `false`;
- `('media', ['audio'], false)` → `false`.

**`vad.test.ts`.** Кадры по 30 мс, `silenceMs: 1000`:
- `no speech ends with no-speech`: уровень `0.005` → `'waiting'` до 6000 мс, а с первого кадра на 6000 мс и дальше — `'no-speech'`.
- `speech then silence ends with speech-end`: 300 мс на `0.005`, 600 мс на `0.1`, затем `0.005`.
  - Во время речи `'speaking'`.
  - `'speech-end'` на первом кадре, где тишина после речи достигает 1000 мс.
  - `lastVoiceAtMs` = 900.
- `a short click is not speech`: 300 мс на `0.005`, 60 мс на `0.2`, затем `0.005` → `'speaking'` ни разу, в итоге `'no-speech'`.
- `a noisy room raises the threshold`: калибровка на `0.03`, речь на `0.2`, потом снова `0.03` → речь найдена, `0.03` считается тишиной, в итоге `'speech-end'`.
- `endless speech stops at maxMs`: всё время `0.1` → `'speech-end'` на 30000 мс.

**`voice-input.test.ts`** (фейковые часы и фейковый рекордер):
- `first toggle listens`: `beforeListen` вызван, `start` вызван, `onListening(true)`, состояние `'listening'`.
- `mic failure shows a notice`: `start` отклоняется → `notice(NOTICE_MIC)`, `onListening(false)`, `'idle'`.
- `second toggle stops and submits`: `stop` возвращает запись → `submit(rec)`, `onListening(false)`, `'idle'`.
- `speech-end from the VAD submits`.
- `no-speech cancels quietly`: `cancel` вызван, ни `submit`, ни `notice`.
- `null recording is not submitted`.
- `toggles within 300 ms are ignored`.
- `toggles while starting are ignored`.

- [ ] **Step 2: Запустить тесты: они должны упасть.**
  - Команда: `npm.cmd test`.
  - Ожидаемо: FAIL.

- [ ] **Step 3: Реализовать модули и склейку.**

- [ ] **Step 4: Тесты, проверка типов и сборка.**
  - Команды: `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`.
  - Ожидаемо: всё зелёное.

- [ ] **Step 5: Проверка руками** (`npm.cmd run dev`, микрофон подключён).
  1. **Обычная фраза.** `Ctrl+Alt+Space`, появляется «listening…», сказать «Привет, как дела?» и замолчать.
     - Примерно через 1 с значок исчезает, показывается «…», затем ответ голосом по-английски.
     - В main видно `[voice] heard (ru, …)`, в renderer — `[voice] first sound … after end of speech`.
  2. **Остановка вторым нажатием.** Нажать, начать говорить, нажать ещё раз → запись останавливается сразу.
  3. **Тишина.** Нажать и молчать → значок исчезает примерно через 6 с, ничего не отправляется.
  4. **Перебивание.** Нажать, пока она говорит → голос обрывается сразу, появляется значок.
  5. **Запрет микрофона.** Параметры Windows → Конфиденциальность → Микрофон → выключить для классических приложений → нажать клавишу.
     - В облачке `NOTICE_MIC`.
     - Включить обратно, нажать снова — работает.
  6. **Ранний запуск.** Нажать в первые секунды после старта, пока помощник грузится → `NOTICE_EARS_WAKING`.

- [ ] **Step 6: Commit.** Сообщение: `feat: push-to-talk hotkey with mic recording, vad and speech recognition`.

---

### Task 9: Сквозная проверка, задержка, заметки

**Files:**
- Create: `docs/plans/2026-12-11-stage-3-4-notes.md`
- Modify (только если понадобится по замерам): `config/settings.json`

- [ ] **Step 1: Полная проверка.**
  - Команды: `npm.cmd test`, `npm.cmd run test:helper`, `npm.cmd run typecheck`, `npm.cmd run build`.
  - Ожидаемо: всё зелёное. Тесты `models` в `test:helper` не пропущены.

- [ ] **Step 2: Замер задержки.**
  - `npm.cmd run dev`, затем 5 голосовых ходов с короткими русскими фразами:
    - «Привет!»;
    - «Который час?»;
    - «Расскажи анекдот.»;
    - «Как тебя зовут?»;
    - «Мне скучно.»
  - Для каждого хода записать `first sound … after end of speech`, время STT из `[voice] heard` и время первого `[voice] tts #0`.
  - Цель: медиана не больше 2500 мс.
  - Если медиана выше, менять по одному параметру и мерить заново:
    1. `voice.whisperModel` → `small` (если стоял `medium`);
    2. затем `voice.silenceMs` → `800`.
  - Каждое изменение — отдельное решение в заметках, с цифрами до и после.

- [ ] **Step 3: Видеопамять.**
  - Во время голосового хода: `nvidia-smi --query-gpu=memory.used,memory.total --format=csv`.
  - Ожидаемо: занято не больше ~10 ГБ из 12.

- [ ] **Step 4: Заметки `docs/plans/2026-12-11-stage-3-4-notes.md`** (Write tool):
  - отступления от плана и решения по ходу, у каждого — цена ошибки;
  - таблица задержек и VRAM;
  - что передать планам 3–4:
    - **режим тишины:** помощнику нужен `/unload` для Whisper;
    - **уши:** «встают уши» требует модели с ушами, в тестовой модели их нет;
    - **трей:** громкость и «замолчать» с сохранением в настройках (сейчас mute живёт только в памяти);
    - **горячая клавиша:** смена на лету;
    - **приоритет реплик:** режиссёр не должен перебивать голосовой ход пользователя.

- [ ] **Step 5: Commit.** Сообщение: `docs: stage 3-4 notes, latency and vram measurements`.

- [ ] **Step 6 (контроллеру): чек-лист для пользователя.** Проверить руками:
  1. Ответ на текст звучит голосом, губы двигаются, облачко прячется после голоса.
  2. `Ctrl+Alt+Space` → русская фраза → английский ответ голосом.
  3. Второе нажатие останавливает запись.
  4. Нажатие во время её речи обрывает голос и начинает слушать.
  5. «Mute voice» в меню правого клика.
  6. Голос выбран и звучит.
