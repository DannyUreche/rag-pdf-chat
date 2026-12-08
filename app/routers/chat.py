# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import rag
from app.database import async_session_maker, get_db
from app.embeddings import embed_query
from app.models import ChatMessage, Conversation, Project, User
from app.routers.conversations import DEFAULT_TITLE, get_owned, own_document_ids, own_project_id
from app.schemas import ChatRequest, ChatResponse, ChatTurn, ChunkResult, SearchRequest, SearchResponse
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


HISTORY_TURNS = 10


def _title_from(question: str) -> str:
    text = " ".join(question.split())
    return text if len(text) <= 60 else text[:57].rstrip() + "…"


@router.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Server-Sent Events: `conversation` (dacă se salvează), `sources`, apoi `token`-uri și `done`.

    Cu `conversation_id`, documentele și istoricul vin din conversația salvată; fără el (și cu
    `save`), se creează o conversație nouă cu documentele din `document_ids`."""
    conv = None
    history = req.history
    doc_ids = req.document_ids
    if req.conversation_id:
        conv = await get_owned(db, current_user.id, req.conversation_id, with_messages=True)
        doc_ids = conv.document_ids
        history = [ChatTurn(role=m.role, content=m.content) for m in conv.messages[-HISTORY_TURNS:]]
    elif req.save:
        conv = Conversation(
            owner_id=current_user.id,
            title=_title_from(req.question),
            document_ids=await own_document_ids(db, current_user.id, req.document_ids),
            project_id=await own_project_id(db, current_user.id, req.project_id),
        )
        db.add(conv)
        await db.commit()
        doc_ids = conv.document_ids
    if conv is not None and conv.title == DEFAULT_TITLE:
        conv.title = _title_from(req.question)
        await db.commit()
    conv_info = (
        {"id": conv.id, "title": conv.title, "document_ids": conv.document_ids, "project_id": conv.project_id}
        if conv is not None else None
    )
    # Instrucțiunile proiectului din care face parte conversația
    instructions = None
    if conv is not None and conv.project_id:
        instructions = await db.scalar(select(Project.instructions).where(Project.id == conv.project_id))

    sources = await _retrieve(db, current_user, req.question, req.top_k, doc_ids, include_intro=True)

    def sse(event: str, data) -> str:
        return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    async def events():
        if conv_info:
            yield sse("conversation", conv_info)
        source_dicts = [s.model_dump() for s in sources]
        yield sse("sources", source_dicts)
        parts = []
        async for text in rag.stream_answer(req.question, sources, history, instructions):
            parts.append(text)
            yield sse("token", text)
        if conv_info:
            await _save_exchange(conv_info["id"], req.question, "".join(parts), source_dicts)
        yield sse("done", {})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


async def _save_exchange(conversation_id: str, question: str, answer: str, sources: list[dict]) -> None:
    # Sesiune proprie: cea din dependință nu e garantată după ce răspunsul a început să curgă.
    async with async_session_maker() as session:
        conv = await session.get(Conversation, conversation_id)
        if conv is None:  # ștearsă între timp
            return
        session.add(ChatMessage(conversation_id=conversation_id, role="user", content=question))
        session.add(ChatMessage(
            conversation_id=conversation_id, role="assistant",
            content=answer or "_Nu am primit niciun răspuns._", sources=sources,
        ))
        conv.updated_at = datetime.now(timezone.utc)
        await session.commit()
