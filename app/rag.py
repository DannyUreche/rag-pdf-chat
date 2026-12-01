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

SYSTEM_PROMPT = """Ești un asistent care răspunde la întrebări despre documentele PDF ale utilizatorului.

Primești fragmente extrase din aceste documente, fiecare marcat cu [n], numele fișierului și pagina.
- Fragmentul marcat „începutul documentului” este începutul primei pagini (coperta). Folosește-l pentru
  întrebări despre titlu, autor, subiect sau scopul documentului. Pe o copertă, primele rânduri sunt de
  obicei numele universității și al facultății; titlul este textul principal de după ele.
- Răspunde doar pe baza fragmentelor. Dacă ele nu conțin răspunsul, spune clar asta în loc să ghicești.
- Citează fragmentele pe care te bazezi cu eticheta lor, de exemplu [1] sau [2][3].
- Răspunde în limba în care este pusă întrebarea (de obicei în română), corect gramatical.
- Răspunde concis; folosește liste scurte doar când ajută."""


async def retrieve(
    session: AsyncSession,
    owner_id: str,
    query_embedding: list[float],
    top_k: int = 5,
    document_ids: list[str] | None = None,
    include_intro: bool = False,
) -> list[ChunkResult]:
    """Caută fragmentele cele mai apropiate de întrebare. Cu include_intro=True adaugă la
    început și primul fragment al fiecărui document găsit (titlu, autor, subiect)."""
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

    if include_intro and rows:
        found_ids = {chunk.id for chunk, _, _ in rows}
        doc_ids = list(dict.fromkeys(chunk.document_id for chunk, _, _ in rows))
        intro_stmt = (
            select(DocumentChunk, Document.filename, distance)
            .join(Document, Document.id == DocumentChunk.document_id)
            .where(DocumentChunk.document_id.in_(doc_ids), DocumentChunk.chunk_index == 0)
        )
        intro_rows = [r for r in (await session.execute(intro_stmt)).all() if r[0].id not in found_ids]
        intro_rows.sort(key=lambda r: doc_ids.index(r[0].document_id))
        rows = intro_rows + list(rows)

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
        page = f", pagina {src.page_number}" if src.page_number else ""
        start = ", începutul documentului" if src.chunk_index == 0 else ""
        parts.append(f"[{i}] ({src.filename}{page}{start})\n{src.text}")
    return "\n\n".join(parts)


def build_messages(question: str, sources: list[ChunkResult], history: list[ChatTurn]) -> list[dict]:
    messages = [{"role": t.role, "content": t.content} for t in history]
    # API-ul cere ca primul mesaj să fie de la utilizator
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    context = build_context(sources) if sources else "(nu au fost găsite fragmente relevante)"
    messages.append(
        {
            "role": "user",
            "content": f"<fragmente>\n{context}\n</fragmente>\n\nÎntrebare: {question}",
        }
    )
    return messages


def llm_configured() -> bool:
    if config.LLM_PROVIDER == "ollama":
        return True
    return bool(os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"))


def model_name() -> str | None:
    if not llm_configured():
        return None
    return config.OLLAMA_MODEL if config.LLM_PROVIDER == "ollama" else config.LLM_MODEL


# ---------------------------------------------------------------- Anthropic (Claude)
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


async def _stream_anthropic(messages: list[dict]) -> AsyncIterator[str]:
    import anthropic

    try:
        async with get_client().beta.messages.stream(**_request_kwargs(messages)) as stream:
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


# ---------------------------------------------------------------- Ollama (local, gratuit)
OLLAMA_UNREACHABLE_MSG = (
    "[Nu mă pot conecta la Ollama la {url}. Verifică că Ollama este instalat și pornit "
    "și că ai descărcat modelul cu: ollama pull {model}]"
)


def _ollama_http_client():
    import httpx

    return httpx.AsyncClient(base_url=config.OLLAMA_BASE_URL, timeout=httpx.Timeout(300.0, connect=5.0))


async def _stream_ollama(messages: list[dict]) -> AsyncIterator[str]:
    import json

    import httpx

    payload = {
        "model": config.OLLAMA_MODEL,
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}, *messages],
        "stream": True,
        "options": {"num_ctx": config.OLLAMA_NUM_CTX, "temperature": 0.2},
    }
    try:
        async with _ollama_http_client() as client:
            async with client.stream("POST", "/api/chat", json=payload) as resp:
                if resp.status_code == 404:
                    yield (
                        f"[Modelul {config.OLLAMA_MODEL} nu este descărcat. "
                        f"Rulează: ollama pull {config.OLLAMA_MODEL}]"
                    )
                    return
                if resp.status_code >= 400:
                    body = (await resp.aread()).decode(errors="replace")[:300]
                    yield f"[Eroare Ollama ({resp.status_code}): {body}]"
                    return
                async for line in resp.aiter_lines():
                    if not line.strip():
                        continue
                    data = json.loads(line)
                    if data.get("error"):
                        yield f"[Eroare Ollama: {data['error']}]"
                        return
                    text = (data.get("message") or {}).get("content")
                    if text:
                        yield text
                    if data.get("done"):
                        return
    except httpx.ConnectError:
        logger.exception("Ollama indisponibil")
        yield OLLAMA_UNREACHABLE_MSG.format(url=config.OLLAMA_BASE_URL, model=config.OLLAMA_MODEL)
    except httpx.TimeoutException:
        yield "[Eroare: Ollama a răspuns prea greu (timeout).]"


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

    messages = build_messages(question, sources, history)
    generator = _stream_ollama if config.LLM_PROVIDER == "ollama" else _stream_anthropic
    async for text in generator(messages):
        yield text


async def answer(question: str, sources: list[ChunkResult], history: list[ChatTurn]) -> str:
    return "".join([part async for part in stream_answer(question, sources, history)])
