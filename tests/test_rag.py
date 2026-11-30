from app.rag import build_messages
from app.schemas import ChatTurn, ChunkResult


def _src(i, page=1):
    return ChunkResult(chunk_id=str(i), document_id="d", filename="f.pdf", page_number=page,
                       chunk_index=i, text=f"text {i}", score=0.9)


def test_build_messages_includes_numbered_context():
    msgs = build_messages("What?", [_src(0), _src(1, 4)], [])
    assert len(msgs) == 1 and msgs[0]["role"] == "user"
    assert "[1] (f.pdf, page 1)" in msgs[0]["content"]
    assert "[2] (f.pdf, page 4)" in msgs[0]["content"]
    assert msgs[0]["content"].endswith("Question: What?")


def test_build_messages_drops_leading_assistant_turns():
    hist = [ChatTurn(role="assistant", content="hi"), ChatTurn(role="user", content="q1"),
            ChatTurn(role="assistant", content="a1")]
    msgs = build_messages("q2", [_src(0)], hist)
    assert [m["role"] for m in msgs] == ["user", "assistant", "user"]
