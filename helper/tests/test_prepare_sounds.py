import json
import sys
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))

from prepare_sounds import main, process_manifest  # noqa: E402


def write_sine(path: Path, seconds: float, rate: int, amp: float, channels: int) -> None:
    t = np.arange(int(seconds * rate)) / rate
    mono = amp * np.sin(2 * np.pi * 440 * t)
    data = np.repeat(mono[:, None], channels, axis=1)
    pcm = (data * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())


def read_wav(path: Path):
    with wave.open(str(path), 'rb') as w:
        params = (w.getnchannels(), w.getframerate(), w.getsampwidth(), w.getnframes())
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2')
    return params, pcm.astype(np.float64) / 32768.0


def dbfs(x: float) -> float:
    return 20 * np.log10(x)


def rms_db(samples: np.ndarray) -> float:
    return dbfs(float(np.sqrt(np.mean(samples ** 2))))


def test_process_manifest_trims_converts_and_matches_loudness(tmp_path):
    src = tmp_path / 'src.wav'
    ref = tmp_path / 'ref.wav'
    out = tmp_path / 'out'
    write_sine(src, 3.0, 44100, 0.9, 2)
    write_sine(ref, 0.5, 48000, 0.1, 2)
    manifest = [{'source': str(src), 'folder': 'happy', 'name': 'cat-test.wav', 'start': 0.5, 'end': 3.0}]

    results = process_manifest(manifest, out, ref)

    target = out / 'happy' / 'cat-test.wav'
    assert target.exists()
    (channels, rate, width, frames), samples = read_wav(target)
    assert (channels, rate, width) == (1, 48000, 2)
    assert frames / rate <= 2.0
    assert dbfs(np.max(np.abs(samples))) <= -1.0
    _, ref_samples = read_wav(ref)
    assert abs(rms_db(samples) - rms_db(ref_samples)) <= 1.0
    assert results[0]['name'] == 'cat-test.wav'
    assert results[0]['duration'] <= 2.0


def test_fades_start_and_end_silent(tmp_path):
    src = tmp_path / 'src.wav'
    ref = tmp_path / 'ref.wav'
    write_sine(src, 1.0, 48000, 0.5, 1)
    write_sine(ref, 0.5, 48000, 0.1, 1)
    process_manifest([{'source': str(src), 'folder': 'nya', 'name': 'cat-a.wav', 'start': 0.0, 'end': 1.0}], tmp_path / 'o', ref)
    _, samples = read_wav(tmp_path / 'o' / 'nya' / 'cat-a.wav')
    assert abs(samples[0]) < 0.01
    assert abs(samples[-1]) < 0.01


def test_peak_limit_wins_over_loudness_match(tmp_path):
    src = tmp_path / 'src.wav'
    ref = tmp_path / 'ref.wav'
    write_sine(src, 1.0, 48000, 0.05, 1)
    write_sine(ref, 0.5, 48000, 0.9, 1)  # loud reference: gain would clip
    process_manifest([{'source': str(src), 'folder': 'sad', 'name': 'cat-b.wav', 'start': 0.0, 'end': 1.0}], tmp_path / 'o', ref)
    _, samples = read_wav(tmp_path / 'o' / 'sad' / 'cat-b.wav')
    assert dbfs(np.max(np.abs(samples))) <= -1.0


def test_cli_reads_manifest(tmp_path):
    src = tmp_path / 'src.wav'
    ref = tmp_path / 'ref.wav'
    write_sine(src, 1.0, 48000, 0.5, 1)
    write_sine(ref, 0.5, 48000, 0.1, 1)
    manifest = tmp_path / 'm.json'
    manifest.write_text(json.dumps([{'source': str(src), 'folder': 'nya', 'name': 'cat-c.wav', 'start': 0.1, 'end': 0.9}]))
    main(['--manifest', str(manifest), '--out', str(tmp_path / 'o'), '--reference', str(ref)])
    assert (tmp_path / 'o' / 'nya' / 'cat-c.wav').exists()
