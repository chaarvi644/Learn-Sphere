import json

import httpx
import pytest

from app.config import settings
from app.services import ollama, providers


class FakeResp:
    def __init__(self, status=200, payload=None, lines=None):
        self.status_code, self._p, self._lines = status, payload or {}, lines or []

    def json(self):
        return self._p

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("err", request=None, response=None)

    def read(self):
        pass

    def iter_lines(self):
        return iter(self._lines)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        pass


def test_ollama_status_and_chat(monkeypatch):
    monkeypatch.setattr(
        httpx, "get", lambda *a, **k: FakeResp(payload={"models": [{"name": "llama3.2:latest"}]})
    )
    s = ollama.status()
    assert s["available"] and s["model_installed"]
    monkeypatch.setattr(httpx, "post", lambda *a, **k: FakeResp(payload={"message": {"content": "hi"}}))
    assert ollama.chat([{"role": "user", "content": "x"}]) == "hi"


def test_ollama_stream_parses_ndjson(monkeypatch):
    lines = [
        json.dumps({"message": {"content": "A"}}),
        json.dumps({"message": {"content": "B"}, "done": True}),
    ]
    monkeypatch.setattr(httpx, "stream", lambda *a, **k: FakeResp(lines=lines))
    assert list(ollama.chat_stream([])) == ["A", "B"]


def test_ollama_stream_error(monkeypatch):
    monkeypatch.setattr(httpx, "stream", lambda *a, **k: FakeResp(status=500))
    with pytest.raises(ollama.OllamaUnavailable):
        list(ollama.chat_stream([]))


def test_youtube_search_normalises(monkeypatch):
    monkeypatch.setattr(settings, "youtube_api_key", "k")
    calls = []

    def fake_get(self, url, params=None):
        calls.append(url)
        if url.endswith("/search"):
            return FakeResp(
                payload={
                    "items": [
                        {
                            "id": {"videoId": "abc"},
                            "snippet": {
                                "title": "T",
                                "description": "D",
                                "thumbnails": {"medium": {"url": "http://t/x.jpg"}},
                            },
                        }
                    ]
                }
            )
        return FakeResp(payload={"items": [{"id": "abc", "contentDetails": {"duration": "PT1H5M"}}]})

    monkeypatch.setattr(httpx.Client, "get", fake_get)
    out = providers.youtube_search("python")
    assert out[0]["url"] == "https://www.youtube.com/watch?v=abc" and out[0]["duration_minutes"] == 65
    assert out[0]["provider"] == "youtube" and len(calls) == 2


def test_youtube_quota_error(monkeypatch):
    monkeypatch.setattr(settings, "youtube_api_key", "k")
    monkeypatch.setattr(httpx.Client, "get", lambda self, url, params=None: FakeResp(status=403))
    with pytest.raises(providers.ProviderError, match="quota"):
        providers.youtube_search("x")


def test_rate_limit(client, monkeypatch):
    from app import ratelimit

    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    ratelimit.reset()
    codes = [
        client.post("/auth/forgot-password", json={"email": "a@example.com"}).status_code for _ in range(7)
    ]
    assert codes[:5] == [200] * 5 and codes[5] == 429
    ratelimit.reset()
