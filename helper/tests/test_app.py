from fastapi.testclient import TestClient

from neko_helper.app import MAX_STT_BYTES, SttResult, create_app


class FakeTts:
    def __init__(self):
        self.calls = []

    def synth(self, text, voice, speed):
        self.calls.append((text, voice, speed))
        if voice == 'bad':
            raise ValueError('unknown voice: bad')
        return b'RIFF....WAVE'


class FakeStt:
    device, model = 'cuda', 'medium'

    def __init__(self, fail_load=False):
        self.loaded = True
        self.fail_load = fail_load

    def unload(self):
        self.loaded = False

    def load(self):
        if self.fail_load:
            raise RuntimeError('out of memory')
        self.loaded = True

    def transcribe(self, audio):
        if audio == b'garbage':
            raise ValueError('cannot decode audio')
        return SttResult(text='привет', language='ru', ms=12)


def tts_body(**overrides):
    body = {'text': 'Hi.', 'voice': 'af_heart', 'speed': 1.0}
    body.update(overrides)
    return body


def post_stt(client, content):
    return client.post('/stt', content=content, headers={'content-type': 'application/octet-stream'})


def test_health_reports_engines():
    body = TestClient(create_app(FakeTts(), FakeStt())).get('/health').json()
    assert body == {'service': 'neko-helper', 'version': 1,
                    'tts': {'ready': True, 'error': None},
                    'stt': {'ready': True, 'device': 'cuda', 'model': 'medium', 'loaded': True, 'error': None}}


def test_health_without_engines():
    body = TestClient(create_app(None, None, {'tts': 'no model file', 'stt': 'cuda failed'})).get('/health').json()
    assert body['tts'] == {'ready': False, 'error': 'no model file'}
    assert body['stt'] == {'ready': False, 'device': None, 'model': None, 'loaded': False, 'error': 'cuda failed'}


def test_tts_returns_wav():
    fake = FakeTts()
    res = TestClient(create_app(fake, FakeStt())).post('/tts', json=tts_body())
    assert res.status_code == 200
    assert res.headers['content-type'].startswith('audio/wav')
    assert res.content == b'RIFF....WAVE'
    assert fake.calls == [('Hi.', 'af_heart', 1.0)]


def test_tts_rejects_bad_input():
    client = TestClient(create_app(FakeTts(), FakeStt()))
    assert client.post('/tts', json=tts_body(text='')).status_code == 422
    assert client.post('/tts', json=tts_body(text='a' * 1001)).status_code == 422
    assert client.post('/tts', json=tts_body(speed=2.5)).status_code == 422
    res = client.post('/tts', json=tts_body(voice='bad'))
    assert res.status_code == 400
    assert res.json() == {'error': 'unknown voice: bad'}


def test_tts_unavailable():
    res = TestClient(create_app(None, FakeStt())).post('/tts', json=tts_body())
    assert res.status_code == 503
    assert res.json() == {'error': 'tts not available'}


def test_stt_transcribes():
    res = post_stt(TestClient(create_app(FakeTts(), FakeStt())), b'webm')
    assert res.status_code == 200
    assert res.json() == {'text': 'привет', 'language': 'ru', 'ms': 12}


def test_stt_rejects():
    client = TestClient(create_app(FakeTts(), FakeStt()))
    assert post_stt(client, b'').status_code == 400
    res = post_stt(client, b'garbage')
    assert res.status_code == 400
    assert res.json() == {'error': 'cannot decode audio'}
    assert post_stt(client, b'x' * (MAX_STT_BYTES + 1)).status_code == 413
    unavailable = post_stt(TestClient(create_app(FakeTts(), None)), b'webm')
    assert unavailable.status_code == 503
    assert unavailable.json() == {'error': 'stt not available'}


def test_requests_with_an_origin_header_are_rejected():
    client = TestClient(create_app(FakeTts(), FakeStt()))
    evil = {'origin': 'http://evil.example'}
    stt = client.post('/stt', content=b'webm', headers={**evil, 'content-type': 'text/plain'})
    assert stt.status_code == 403
    assert client.post('/tts', json=tts_body(), headers=evil).status_code == 403
    assert client.get('/health', headers=evil).status_code == 403
    assert client.get('/health').status_code == 200


def test_stt_unload_and_load():
    client = TestClient(create_app(FakeTts(), FakeStt()))
    assert client.post('/stt/unload').json() == {'loaded': False}
    assert client.get('/health').json()['stt']['loaded'] is False
    assert client.post('/stt/load').json() == {'loaded': True}
    assert client.get('/health').json()['stt']['loaded'] is True


def test_stt_load_failure_is_500():
    client = TestClient(create_app(FakeTts(), FakeStt(fail_load=True)))
    client.post('/stt/unload')
    res = client.post('/stt/load')
    assert res.status_code == 500
    assert res.json() == {'error': 'out of memory'}


def test_unload_without_stt_is_503():
    client = TestClient(create_app(FakeTts(), None))
    assert client.post('/stt/unload').status_code == 503
    assert client.post('/stt/load').status_code == 503


def test_unload_from_a_browser_is_403():
    client = TestClient(create_app(FakeTts(), FakeStt()))
    evil = {'origin': 'http://evil.example'}
    assert client.post('/stt/unload', headers=evil).status_code == 403
    assert client.post('/stt/load', headers=evil).status_code == 403


def test_health_with_tts_off_has_no_error():
    body = TestClient(create_app(None, FakeStt())).get('/health').json()
    assert body['tts'] == {'ready': False, 'error': None}
