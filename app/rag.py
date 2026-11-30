"""Retrieval (căutare vectorială în pgvector) + generarea răspunsului cu Claude."""
import logging
import os
from collections.abc import AsyncIterator

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import config
from app.models import Document, DocumentChunk, DocumentStatus
from app.schemas import ChatTurn, ChunkResult

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are an assistant that answers questions about the user's PDF documents.

You receive excerpts retrieved from those documents, each labelled [n] with its file name and page.
- Base your answer only on the excerpts. If they do not contain the answer, say so plainly instead of guessing.
- Cite the excerpts you rely on with their labels, e.g. [1] or [2][3].
- Answer in the same language as the question.
- Keep the answer focused; use short lists only where they help."""


async def retrieve(
    session: AsyncSession,
    owner_id: str,
    query_embedding: list[float],
    top_k: int = 5,
    document_ids: list[str] | None = None,
) -> list[ChunkResult]:
    distance = DocumentChunk.embedding.cosine_distance(query_embedding).label("distance")
    stmt = (
        select(DocumentChunk, Document.filename, distance)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(Document.owner_id == owner_id, Document.status == DocumentStatus.COMPLETED.value)
        .order_by(distance)
        .limit(top_k)
    )
    if document_ids:
        stmt = stmt.where(Document.id.in_(document_ids))

    rows = (await session.execute(stmt)).all()
    return [
        ChunkResult(
            chunk_id=chunk.id,
            document_id=chunk.document_id,
            filename=filename,
            page_number=chunk.page_number,
            chunk_index=chunk.chunk_index,
            text=chunk.text_content,
            score=round(1 - float(dist), 4),
        )
        for chunk, filename, dist in rows
    ]


def build_context(sources: list[ChunkResult]) -> str:
    parts = []
    for i, src in enumerate(sources, start=1):
        page = f", page {src.page_number}" if src.page_number else ""
        parts.append(f"[{i}] ({src.filename}{page})\n{src.text}")
    return "\n\n".join(parts)


def build_messages(question: str, sources: list[ChunkResult], history: list[ChatTurn]) -> list[dict]:
    messages = [{"role": t.role, "content": t.content} for t in history]
    # API-ul cere ca primul mesaj să fie de la utilizator
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    context = build_context(sources) if sources else "(no relevant excerpts were found)"
    messages.append(
        {
            "role": "user",
            "content": f"<excerpts>\n{context}\n</excerpts>\n\nQuestion: {question}",
        }
    )
    return messages


def llm_configured() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"))


_client = None


def get_client():
    global _client
    if _client is None:
        import anthropic

        _client = anthropic.AsyncAnthropic()
    return _client


def _request_kwargs(messages: list[dict]) -> dict:
    return {
        "model": config.LLM_MODEL,
        "max_tokens": config.LLM_MAX_TOKENS,
        "system": SYSTEM_PROMPT,
        "messages": messages,
        "output_config": {"effort": config.LLM_EFFORT},
        # La un refuz al clasificatorilor de siguranță, API-ul reîncearcă automat pe un model de rezervă.
        "betas": ["server-side-fallback-2026-07-01"],
        "fallbacks": "default",
    }


NOT_CONFIGURED_MSG = (
    "LLM-ul nu este configurat (lipsește ANTHROPIC_API_KEY). "
    "Mai jos sunt fragmentele cele mai relevante găsite în documente."
)
NO_SOURCES_MSG = "Nu am găsit fragmente relevante în documentele procesate."
REFUSAL_MSG = "Modelul a refuzat să răspundă la această întrebare."


async def stream_answer(
    question: str, sources: list[ChunkResult], history: list[ChatTurn]
) -> AsyncIterator[str]:
    """Generează textul răspunsului bucată cu bucată."""
    if not sources:
        yield NO_SOURCES_MSG
        return
    if not llm_configured():
        yield NOT_CONFIGURED_MSG
        return

    import anthropic

    try:
        async with get_client().beta.messages.stream(
            **_request_kwargs(build_messages(question, sources, history))
        ) as stream:
            async for text in stream.text_stream:
                yield text
            final = await stream.get_final_message()
        if final.stop_reason == "refusal":
            yield f"\n\n{REFUSAL_MSG}"
        elif final.stop_reason == "max_tokens":
            yield "\n\n[răspuns trunchiat]"
    except anthropic.AuthenticationError:
        logger.exception("Cheie API invalidă")
        yield "\n\n[Eroare: cheia API Anthropic este invalidă.]"
    except anthropic.RateLimitError:
        yield "\n\n[Eroare: limita de cereri a fost atinsă, încearcă din nou în curând.]"
    except anthropic.APIStatusError as exc:
        logger.exception("Eroare API Anthropic")
        yield f"\n\n[Eroare API ({exc.status_code}).]"
    except anthropic.APIConnectionError:
        logger.exception("Eroare de conexiune Anthropic")
        yield "\n\n[Eroare: nu s-a putut contacta serviciul LLM.]"


async def answer(question: str, sources: list[ChunkResult], history: list[ChatTurn]) -> str:
    return "".join([part async for part in stream_answer(question, sources, history)])
