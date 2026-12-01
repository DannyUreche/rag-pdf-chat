import json

from fastapi import APIRouter, Depends
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app import rag
from app.database import get_db
from app.embeddings import embed_query
from app.models import User
from app.schemas import ChatRequest, ChatResponse, ChunkResult, SearchRequest, SearchResponse
from app.security import get_current_user

router = APIRouter(tags=["Search & Chat"])


async def _retrieve(
    db: AsyncSession, user: User, query: str, top_k: int, doc_ids, include_intro: bool = False
) -> list[ChunkResult]:
    # Calculul embedding-ului e CPU-bound: îl rulăm în threadpool ca să nu blocăm event loop-ul.
    vector = await run_in_threadpool(embed_query, query)
    return await rag.retrieve(db, user.id, vector, top_k, doc_ids, include_intro)


@router.post("/search", response_model=SearchResponse)
async def semantic_search(
    req: SearchRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    results = await _retrieve(db, current_user, req.query, req.top_k, req.document_ids)
    return SearchResponse(query=req.query, results=results)


@router.post("/chat", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sources = await _retrieve(
        db, current_user, req.question, req.top_k, req.document_ids, include_intro=True
    )
    answer = await rag.answer(req.question, sources, req.history)
    return ChatResponse(
        answer=answer, sources=sources, model=rag.model_name()
    )


@router.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Server-Sent Events: întâi evenimentul `sources`, apoi `token`-uri, la final `done`."""
    sources = await _retrieve(
        db, current_user, req.question, req.top_k, req.document_ids, include_intro=True
    )

    def sse(event: str, data) -> str:
        return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    async def events():
        yield sse("sources", [s.model_dump() for s in sources])
        async for text in rag.stream_answer(req.question, sources, req.history):
            yield sse("token", text)
        yield sse("done", {})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
