import io
import wave
from pathlib import Path

import numpy as np
import pytest

from neko_helper.tts import KokoroTts, parse_voice_spec, to_wav_bytes

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / 'resources/voice/kokoro-v1.0.onnx'
VOICES = ROOT / 'resources/voice/voices-v1.0.bin'


@pytest.fixture(scope='module')
def kokoro():
    if not MODEL.exists() or not VOICES.exists():
        pytest.skip('kokoro model files not downloaded')
    return KokoroTts(str(MODEL), str(VOICES))


def test_parse_single():
    assert parse_voice_spec('af_heart') == [('af_heart', 1.0)]


def test_parse_blend_normalizes():
    assert parse_voice_spec('af_heart:3, af_bella:1') == [('af_heart', 0.75), ('af_bella', 0.25)]


@pytest.mark.parametrize('bad', ['', 'af_heart:0', 'af_heart:-1', 'AF_heart', 'af heart', 'af_heart:x', 'af_heart,,af_bella'])
def test_parse_rejects(bad):
    with pytest.raises(ValueError):
        parse_voice_spec(bad)


def test_wav_header():
    with wave.open(io.BytesIO(to_wav_bytes(np.zeros(2400, np.float32), 24000))) as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()) == (1, 2, 24000, 2400)


def test_wav_clips():
    with wave.open(io.BytesIO(to_wav_bytes(np.array([2.0, -2.0], np.float32), 24000))) as w:
        frames = np.frombuffer(w.readframes(2), dtype='<i2')
    assert frames.tolist() == [32767, -32767]


def test_missing_files():
    with pytest.raises(FileNotFoundError):
        KokoroTts('nope.onnx', 'nope.bin')


@pytest.mark.models
def test_kokoro_speaks(kokoro):
    wav = kokoro.synth("Hmph. Fine, I'll help you, baka.", 'af_heart', 1.0)
    with wave.open(io.BytesIO(wav)) as w:
        assert w.getframerate() == 24000
        assert w.getnframes() / 24000 > 0.5


@pytest.mark.models
def test_kokoro_blend(kokoro):
    assert kokoro.synth('Nyah.', 'af_heart:0.5,af_bella:0.5', 1.1).startswith(b'RIFF')


@pytest.mark.models
def test_kokoro_unknown_voice(kokoro):
    with pytest.raises(ValueError):
        kokoro.synth('Hi.', 'af_nobody', 1.0)


@pytest.mark.models
def test_kokoro_empty_text(kokoro):
    with pytest.raises(ValueError, match='nothing to say'):
        kokoro.synth('   ', 'af_heart', 1.0)
