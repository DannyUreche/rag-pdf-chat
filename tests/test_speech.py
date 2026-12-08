# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import httpx
from fastapi.testclient import TestClient

from app import config
from app.main import app
from app.routers import speech
from app.security import get_current_user


def _client(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(speech.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    app.dependency_overrides[get_current_user] = lambda: object()
    return TestClient(app)


def test_transcribe_returns_text_and_detected_language(monkeypatch):
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["body"] = request.content
        return httpx.Response(200, json={"text": " Care este termenul? ", "language": "romanian"})

    monkeypatch.setattr(config, "SPEECH_API_KEY", "k")
    monkeypatch.setattr(config, "SPEECH_BASE_URL", "https://stt.test/v1")
    try:
        res = _client(monkeypatch, handler).post(
            "/speech/transcribe", files={"audio": ("a.webm", b"x" * 2000, "audio/webm")})
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 200
    assert res.json() == {"text": "Care este termenul?", "language": "romanian"}
    assert seen["url"] == "https://stt.test/v1/audio/transcriptions"
    assert b'name="language"' not in seen["body"]  # fără limbă impusă: Whisper o detectează


def test_transcribe_without_key_is_503(monkeypatch):
    monkeypatch.setattr(config, "SPEECH_API_KEY", None)
    try:
        res = _client(monkeypatch, lambda r: httpx.Response(500)).post(
            "/speech/transcribe", files={"audio": ("a.webm", b"x" * 2000, "audio/webm")})
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 503
