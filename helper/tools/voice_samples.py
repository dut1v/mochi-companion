"""Render a sample line in several Kokoro voices/blends and print timings.

Run from helper/: .venv\\Scripts\\python.exe tools\\voice_samples.py --out ..\\voice-samples
"""
import argparse
import io
import sys
import time
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from neko_helper.tts import KokoroTts  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TEXT = "Hmph! It's not like I learned to talk just for you, baka. ...Okay, maybe a little. Nyah."
SPECS = [
    'af_heart', 'af_alloy', 'af_aoede', 'af_bella', 'af_jessica', 'af_kore', 'af_nicole',
    'af_nova', 'af_river', 'af_sarah', 'af_sky',
    'af_heart:0.5,af_bella:0.5', 'af_bella:0.6,af_sky:0.4', 'af_heart:0.6,af_nicole:0.4',
]


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument('--out', required=True)
    p.add_argument('--model', default=str(ROOT / 'resources/voice/kokoro-v1.0.onnx'))
    p.add_argument('--voices', default=str(ROOT / 'resources/voice/voices-v1.0.bin'))
    args = p.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    tts = KokoroTts(args.model, args.voices)
    for spec in SPECS:
        t0 = time.perf_counter()
        wav = tts.synth(TEXT, spec, 1.0)
        synth_ms = (time.perf_counter() - t0) * 1000
        with wave.open(io.BytesIO(wav)) as w:
            audio_ms = w.getnframes() / w.getframerate() * 1000
        (out / (spec.replace(':', '-').replace(',', '+') + '.wav')).write_bytes(wav)
        print(f'{spec}: synth {synth_ms:.0f} ms, audio {audio_ms:.0f} ms, RTF {synth_ms / audio_ms:.2f}', flush=True)


if __name__ == '__main__':
    main()
