def test_no_kokoro_args_skips_tts(monkeypatch):
    import neko_helper.stt as stt_mod

    monkeypatch.setattr(stt_mod, 'WhisperStt', lambda model, d: object())
    from neko_helper.__main__ import load_engines, parse_args

    tts, stt, errors = load_engines(parse_args(['--whisper-model', 'medium']))
    assert tts is None and stt is not None and 'tts' not in errors
