import argparse

import uvicorn

from .app import SttEngine, TtsEngine, create_app


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(prog='neko_helper')
    p.add_argument('--port', type=int, default=8765)
    p.add_argument('--kokoro-model')
    p.add_argument('--kokoro-voices')
    p.add_argument('--whisper-model', default='medium')
    p.add_argument('--whisper-dir')
    return p.parse_args(argv)


def load_engines(args: argparse.Namespace) -> tuple[TtsEngine | None, SttEngine | None, dict[str, str]]:
    errors: dict[str, str] = {}
    tts: TtsEngine | None = None
    if args.kokoro_model:
        try:
            from .tts import KokoroTts

            tts = KokoroTts(args.kokoro_model, args.kokoro_voices)
        except Exception as e:  # noqa: BLE001 - reported to the client via /health
            errors['tts'] = str(e) or type(e).__name__
    stt: SttEngine | None = None
    try:
        from .stt import WhisperStt

        stt = WhisperStt(args.whisper_model, args.whisper_dir)
    except Exception as e:  # noqa: BLE001 - reported to the client via /health
        errors['stt'] = str(e) or type(e).__name__
    return tts, stt, errors


def main() -> None:
    args = parse_args()
    tts, stt, errors = load_engines(args)
    print(f"[helper] tts: {'ready' if tts else errors.get('tts', 'off')}", flush=True)
    print(f"[helper] stt: {f'{stt.device}/{stt.model}' if stt else errors.get('stt', 'unavailable')}", flush=True)
    uvicorn.run(create_app(tts, stt, errors), host='127.0.0.1', port=args.port, log_level='warning')


if __name__ == '__main__':
    main()
