"""Benchmarks Whisper small/medium on the test recordings.

Run from helper/: .venv\\Scripts\\python.exe tools\\stt_bench.py
Rule: default is 'medium' if it runs on cuda, ru-privet.wav median <= 700 ms and both
recordings are recognised; otherwise 'small'.
"""
import statistics
import sys
import time
from pathlib import Path

HELPER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HELPER))

from neko_helper.stt import WhisperStt  # noqa: E402

ROOT = HELPER.parent
WHISPER_DIR = str(ROOT / 'resources/whisper')
FIXTURES = HELPER / 'tests/fixtures'
EXPECT = {'ru-privet.wav': 'привет', 'en-hello.wav': 'hello'}


def main() -> None:
    verdict: dict[str, dict] = {}
    for name in ('small', 'medium'):
        stt = WhisperStt(name, WHISPER_DIR)
        info = {'device': stt.device, 'ok': True, 'ru_ms': None}
        for fixture, word in EXPECT.items():
            data = (FIXTURES / fixture).read_bytes()
            times, text = [], ''
            for _ in range(3):
                t = time.perf_counter()
                text = stt.transcribe(data).text
                times.append((time.perf_counter() - t) * 1000)
            med = statistics.median(times)
            print(f'{name} {stt.device} {fixture}: median {med:.0f} ms "{text}"')
            if word not in text.lower():
                info['ok'] = False
            if fixture == 'ru-privet.wav':
                info['ru_ms'] = med
        verdict[name] = info
    m = verdict['medium']
    choose_medium = m['device'] == 'cuda' and m['ru_ms'] <= 700 and m['ok']
    print(f"default whisper model: {'medium' if choose_medium else 'small'}")


if __name__ == '__main__':
    main()
