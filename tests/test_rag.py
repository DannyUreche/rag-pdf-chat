# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
from app.rag import build_messages
from app.schemas import ChatTurn, ChunkResult


def _src(i, page=1):
    return ChunkResult(chunk_id=str(i), document_id="d", filename="f.pdf", page_number=page,
                       chunk_index=i, text=f"text {i}", score=0.9)


def test_build_messages_includes_numbered_context():
    msgs = build_messages("What?", [_src(0), _src(1, 4)], [])
    assert len(msgs) == 1 and msgs[0]["role"] == "user"
    assert "[1] (f.pdf, pagina 1, începutul documentului)" in msgs[0]["content"]
    assert "[2] (f.pdf, pagina 4)" in msgs[0]["content"]
    assert msgs[0]["content"].endswith("Întrebare: What?")


def test_build_messages_drops_leading_assistant_turns():
    hist = [ChatTurn(role="assistant", content="hi"), ChatTurn(role="user", content="q1"),
            ChatTurn(role="assistant", content="a1")]
    msgs = build_messages("q2", [_src(0)], hist)
    assert [m["role"] for m in msgs] == ["user", "assistant", "user"]


import json

import httpx
import pytest

from app import config, rag


@pytest.fixture
def anyio_backend():
    return "asyncio"


def _mock_ollama(monkeypatch, handler):
    monkeypatch.setattr(config, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(
        rag, "_ollama_http_client",
        lambda: httpx.AsyncClient(base_url="http://ollama", transport=httpx.MockTransport(handler)),
    )


@pytest.mark.anyio
async def test_ollama_streams_answer(monkeypatch):
    seen = {}

    def handler(request):
        seen["body"] = json.loads(request.content)
        lines = [
            {"message": {"content": "Titlul este "}, "done": False},
            {"message": {"content": "Caiet de practică [1]."}, "done": False},
            {"message": {"content": ""}, "done": True},
        ]
        return httpx.Response(200, text="\n".join(json.dumps(x) for x in lines))

    _mock_ollama(monkeypatch, handler)
    out = await rag.answer("Care e titlul?", [_src(0)], [])
    assert out == "Titlul este Caiet de practică [1]."
    assert seen["body"]["model"] == config.OLLAMA_MODEL
    assert seen["body"]["messages"][0]["role"] == "system"
    assert "Întrebare: Care e titlul?" in seen["body"]["messages"][-1]["content"]


@pytest.mark.anyio
async def test_ollama_missing_model(monkeypatch):
    _mock_ollama(monkeypatch, lambda r: httpx.Response(404, json={"error": "model not found"}))
    out = await rag.answer("q", [_src(0)], [])
    assert "ollama pull" in out


@pytest.mark.anyio
async def test_ollama_unreachable(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("refused")

    _mock_ollama(monkeypatch, handler)
    out = await rag.answer("q", [_src(0)], [])
    assert "Nu mă pot conecta la Ollama" in out


def _mock_openai(monkeypatch, handler):
    monkeypatch.setattr(config, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(config, "OPENAI_API_KEY", "test-key")
    monkeypatch.setattr(
        rag, "_openai_http_client",
        lambda: httpx.AsyncClient(base_url="http://groq", transport=httpx.MockTransport(handler)),
    )


@pytest.mark.anyio
async def test_openai_compatible_streams_answer(monkeypatch):
    seen = {}

    def handler(request):
        seen["body"] = json.loads(request.content)
        events = [
            {"choices": [{"delta": {"role": "assistant"}}]},
            {"choices": [{"delta": {"content": "Preavizul este "}}]},
            {"choices": [{"delta": {"content": "de 30 de zile [1]."}}]},
        ]
        text = "".join(f"data: {json.dumps(e)}\n\n" for e in events) + "data: [DONE]\n\n"
        return httpx.Response(200, text=text)

    _mock_openai(monkeypatch, handler)
    out = await rag.answer("Care e preavizul?", [_src(0)], [])
    assert out == "Preavizul este de 30 de zile [1]."
    assert seen["body"]["stream"] is True
    assert seen["body"]["messages"][0]["role"] == "system"


@pytest.mark.anyio
async def test_openai_compatible_bad_key(monkeypatch):
    _mock_openai(monkeypatch, lambda r: httpx.Response(401, json={"error": "invalid key"}))
    out = await rag.answer("q", [_src(0)], [])
    assert "cheia API" in out


def test_openai_compatible_not_configured_without_key(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(config, "OPENAI_API_KEY", None)
    assert rag.llm_configured() is False


def test_haiku_requests_skip_server_side_fallback(monkeypatch):
    monkeypatch.setattr(config, "LLM_MODEL", "claude-haiku-5-5")
    assert "fallbacks" not in rag._request_kwargs([])
    monkeypatch.setattr(config, "LLM_MODEL", "claude-opus-5-5")
    kwargs = rag._request_kwargs([])
    assert kwargs["fallbacks"] == "default" and kwargs["betas"]
