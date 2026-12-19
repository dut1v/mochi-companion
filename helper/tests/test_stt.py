import io
import os
import wave
from pathlib import Path

import numpy as np
import pytest

from neko_helper.stt import WhisperStt, add_cuda_dll_dirs, is_hallucination, load_whisper, pick_language

ROOT = Path(__file__).resolve().parents[2]
WHISPER_DIR = ROOT / 'resources/whisper'
FIXTURES = Path(__file__).parent / 'fixtures'
KOKORO_MODEL = ROOT / 'resources/voice/kokoro-v1.0.onnx'
KOKORO_VOICES = ROOT / 'resources/voice/voices-v1.0.bin'


@pytest.fixture(scope='module')
def stt():
    name = os.environ.get('NEKO_WHISPER_MODEL', 'medium')
    if not (WHISPER_DIR / f'models--Systran--faster-whisper-{name}').exists():
        pytest.skip('whisper model not downloaded')
    return WhisperStt(name, str(WHISPER_DIR))


def test_pick_language():
    assert pick_language([('uk', 0.5), ('ru', 0.3), ('en', 0.1)]) == 'ru'
    assert pick_language([('en', 0.6), ('ru', 0.02)]) == 'en'
    assert pick_language([('de', 0.9)]) == 'en'


def test_pick_language_russian_with_an_english_name():
    # "Открой Discord" with its start cut off, then with noise: measured on the medium model
    assert pick_language([('en', 0.300), ('ru', 0.285)]) == 'ru'
    assert pick_language([('en', 0.242), ('ru', 0.135)]) == 'ru'


@pytest.mark.parametrize('text', ['Продолжение следует...', 'Субтитры сделал DimaTorzok', 'Thanks for watching!', '   ', '...'])
def test_hallucinations(text):
    assert is_hallucination(text)


@pytest.mark.parametrize('text', ['Привет, Мочи', 'Thank you, Mochi.', 'What time is it?'])
def test_real_speech(text):
    assert not is_hallucination(text)


def test_add_cuda_dll_dirs(tmp_path, monkeypatch):
    for sub in ('cublas/bin', 'cudnn/bin', 'nvrtc'):
        (tmp_path / 'nvidia' / sub).mkdir(parents=True)
    monkeypatch.setenv('PATH', 'old-path')
    monkeypatch.setattr(os, 'add_dll_directory', lambda p: None, raising=False)
    result = add_cuda_dll_dirs([str(tmp_path)])
    assert result == sorted([str(tmp_path / 'nvidia/cublas/bin'), str(tmp_path / 'nvidia/cudnn/bin')])
    assert os.environ['PATH'].split(os.pathsep)[:2] == result
    assert os.environ['PATH'].endswith('old-path')


def test_add_cuda_dll_dirs_empty(tmp_path):
    assert add_cuda_dll_dirs([str(tmp_path)]) == []


class FakeModel:
    def __init__(self, fail_transcribe=False):
        self.fail_transcribe = fail_transcribe

    def transcribe(self, audio, **kwargs):
        if self.fail_transcribe:
            raise RuntimeError('cudnn failed')
        return iter([]), None

    def detect_language(self, audio):
        return None, None, [('en', 0.9)]


def test_load_whisper_falls_back_to_cpu(capsys):
    calls = []

    def factory(*args, **kwargs):
        calls.append((args, kwargs))
        if kwargs.get('device') == 'cuda':
            raise RuntimeError('cublas64_12.dll not found')
        return FakeModel()

    model, device, name = load_whisper('medium', 'root', factory)
    assert (device, name) == ('cpu', 'small')
    assert isinstance(model, FakeModel)
    args, kwargs = calls[1]
    assert args[0] == 'small'
    assert kwargs['device'] == 'cpu'
    assert kwargs['compute_type'] == 'int8'
    assert kwargs['local_files_only'] is True
    assert kwargs['download_root'] == 'root'
    assert 'falling back to cpu small' in capsys.readouterr().out


def test_load_whisper_warmup_failure_falls_back():
    def factory(*args, **kwargs):
        return FakeModel(fail_transcribe=kwargs.get('device') == 'cuda')

    _, device, name = load_whisper('medium', 'root', factory)
    assert (device, name) == ('cpu', 'small')


def test_load_whisper_cuda_ok():
    calls = []

    def factory(*args, **kwargs):
        calls.append((args, kwargs))
        return FakeModel()

    _, device, name = load_whisper('medium', 'root', factory)
    assert (device, name) == ('cuda', 'medium')
    assert len(calls) == 1
    assert calls[0][1]['compute_type'] == 'float16'
    assert calls[0][1]['local_files_only'] is True


class CountingFactory:
    def __init__(self):
        self.calls = 0

    def __call__(self, *args, **kwargs):
        self.calls += 1
        return FakeModel()


def make_stt():
    factory = CountingFactory()
    return WhisperStt('medium', 'root', factory), factory


def test_unload_drops_the_model():
    stt, _ = make_stt()
    assert stt.loaded is True
    stt.unload()
    assert stt.loaded is False


def test_load_twice_builds_once():
    stt, factory = make_stt()
    stt.unload()
    stt.load()
    stt.load()
    assert stt.loaded is True
    assert factory.calls == 2  # initial + one reload


def test_load_when_already_loaded_does_nothing():
    stt, factory = make_stt()
    stt.load()
    assert factory.calls == 1


def test_transcribe_reloads_after_unload(monkeypatch):
    import neko_helper.stt as mod

    monkeypatch.setattr(mod, 'decode_audio', lambda *a, **k: np.zeros(16000, np.float32))
    stt, factory = make_stt()
    stt.unload()
    result = stt.transcribe(b'x')
    assert factory.calls == 2
    assert stt.loaded is True
    assert result.text == ''


@pytest.mark.models
def test_whisper_russian(stt):
    r = stt.transcribe((FIXTURES / 'ru-privet.wav').read_bytes())
    assert r.language == 'ru'
    assert 'привет' in r.text.lower()


@pytest.mark.models
def test_whisper_english(stt):
    r = stt.transcribe((FIXTURES / 'en-hello.wav').read_bytes())
    assert r.language == 'en'
    assert 'hello' in r.text.lower()


@pytest.mark.models
def test_whisper_webm(stt, tmp_path):
    import av

    if 'libopus' not in av.codecs_available:
        pytest.skip('PyAV has no libopus encoder')
    out = tmp_path / 'ru.webm'
    with av.open(str(FIXTURES / 'ru-privet.wav')) as src, av.open(str(out), 'w', format='webm') as dst:
        stream = dst.add_stream('libopus', rate=48000)
        stream.layout = 'mono'
        resampler = av.AudioResampler(format='s16', layout='mono', rate=48000)
        for frame in src.decode(audio=0):
            for f in resampler.resample(frame):
                for packet in stream.encode(f):
                    dst.mux(packet)
        for packet in stream.encode(None):
            dst.mux(packet)
    r = stt.transcribe(out.read_bytes())
    assert 'привет' in r.text.lower()


@pytest.mark.models
def test_whisper_silence(stt):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(np.zeros(32000, np.int16).tobytes())
    assert stt.transcribe(buf.getvalue()).text == ''


@pytest.mark.models
def test_whisper_garbage(stt):
    with pytest.raises(ValueError):
        stt.transcribe(b'not audio at all')


@pytest.mark.models
def test_endpoints_with_real_engines(stt):
    if not KOKORO_MODEL.exists() or not KOKORO_VOICES.exists():
        pytest.skip('kokoro model files not downloaded')
    from fastapi.testclient import TestClient

    from neko_helper.app import create_app
    from neko_helper.tts import KokoroTts

    client = TestClient(create_app(KokoroTts(str(KOKORO_MODEL), str(KOKORO_VOICES)), stt))
    r = client.post('/tts', json={'text': 'Hmph. Fine.', 'voice': 'af_heart', 'speed': 1.0})
    assert r.status_code == 200
    assert r.content.startswith(b'RIFF')
    r = client.post('/stt', content=(FIXTURES / 'ru-privet.wav').read_bytes())
    assert r.status_code == 200
    body = r.json()
    assert body['language'] == 'ru'
    assert 'привет' in body['text'].lower()
