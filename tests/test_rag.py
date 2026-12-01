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
