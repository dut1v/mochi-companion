"""Cut, convert and loudness-match cat clips for resources/sounds.

Usage:
  prepare_sounds.py --manifest m.json --out resources/sounds --reference resources/sounds/annoyed/hmph.wav

The manifest is a list of {"source", "folder", "name", "start", "end"} (seconds).
Each clip becomes mono 48 kHz 16-bit WAV, at most 2.0 s, with 20 ms fades, RMS
matched to the reference file (the reference itself is never modified) and
peak at most -1 dBFS.
"""
import argparse
import json
import wave
from pathlib import Path

import av
import numpy as np

RATE = 48000
MAX_SECONDS = 2.0
FADE_SECONDS = 0.02
PEAK_LIMIT = 10 ** (-1.0 / 20)


def decode_mono(path: Path) -> np.ndarray:
    """Decode any audio file to float32 mono at RATE (channels averaged)."""
    # Keep the source layout: libswresample's own downmix adds +3 dB for
    # identical channels, which would skew the loudness match.
    resampler = av.AudioResampler(format='fltp', rate=RATE)
    chunks = []
    with av.open(str(path)) as container:
        stream = container.streams.audio[0]
        for frame in container.decode(stream):
            for out in resampler.resample(frame):
                chunks.append(out.to_ndarray().mean(axis=0))
        for out in resampler.resample(None):
            chunks.append(out.to_ndarray().mean(axis=0))
    return np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64))))


def fade(x: np.ndarray) -> np.ndarray:
    n = min(int(FADE_SECONDS * RATE), len(x) // 2)
    if n:
        ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)
        x[:n] *= ramp
        x[-n:] *= ramp[::-1]
    return x


def write_wav(path: Path, samples: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.round(np.clip(samples, -1.0, 1.0) * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())


def process_clip(entry: dict, out_dir: Path, target_rms: float) -> dict:
    audio = decode_mono(Path(entry['source']))
    start = max(0.0, float(entry['start']))
    end = min(float(entry['end']), start + MAX_SECONDS)
    clip = audio[int(start * RATE):int(end * RATE)].astype(np.float32).copy()
    if len(clip) == 0 or rms(clip) == 0:
        raise ValueError(f"{entry['name']}: empty or silent segment")
    gain = target_rms / rms(clip)
    gain = min(gain, PEAK_LIMIT / float(np.max(np.abs(clip))))
    clip = fade(clip * gain)
    # Fades only lower samples, so the peak limit still holds.
    write_wav(out_dir / entry['folder'] / entry['name'], clip)
    peak = float(np.max(np.abs(clip)))
    return {
        'folder': entry['folder'],
        'name': entry['name'],
        'duration': len(clip) / RATE,
        'rms_dbfs': 20 * np.log10(rms(clip)),
        'peak_dbfs': 20 * np.log10(peak),
    }


def process_manifest(manifest: list, out_dir: Path, reference: Path) -> list:
    target_rms = rms(decode_mono(Path(reference)))
    return [process_clip(entry, Path(out_dir), target_rms) for entry in manifest]


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--manifest', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--reference', required=True, type=Path)
    args = parser.parse_args(argv)
    manifest = json.loads(args.manifest.read_text(encoding='utf-8'))
    for r in process_manifest(manifest, args.out, args.reference):
        print(f"{r['folder']}/{r['name']}: {r['duration']:.2f} s, rms {r['rms_dbfs']:.1f} dBFS, peak {r['peak_dbfs']:.1f} dBFS")


if __name__ == '__main__':
    main()
