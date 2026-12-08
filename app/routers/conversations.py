# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Conversații salvate: listă, deschidere, redenumire / schimbarea documentelor, ștergere."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models import Conversation, Document, Project, User
from app.schemas import ConversationCreate, ConversationDetail, ConversationOut, ConversationUpdate
from app.security import get_current_user

router = APIRouter(prefix="/conversations", tags=["Conversations"])

DEFAULT_TITLE = "Conversație nouă"


async def own_document_ids(db: AsyncSession, user_id: str, ids: list[str] | None) -> list[str] | None:
    """Păstrează doar documentele utilizatorului; listă goală sau None = toate documentele."""
    if not ids:
        return None
    rows = await db.execute(select(Document.id).where(Document.owner_id == user_id, Document.id.in_(ids)))
    found = set(rows.scalars())
    kept = [i for i in dict.fromkeys(ids) if i in found]
    if not kept:
        raise HTTPException(status_code=422, detail="Documentele alese nu există.")
    return kept


async def own_project_id(db: AsyncSession, user_id: str, project_id: str | None) -> str | None:
    """Verifică că proiectul e al utilizatorului; gol sau None = fără proiect."""
    if not project_id:
        return None
    found = await db.scalar(select(Project.id).where(Project.id == project_id, Project.owner_id == user_id))
    if found is None:
        raise HTTPException(status_code=404, detail="Proiectul nu a fost găsit.")
    return found


async def get_owned(db: AsyncSession, user_id: str, conversation_id: str, with_messages=False) -> Conversation:
    stmt = select(Conversation).where(Conversation.id == conversation_id, Conversation.owner_id == user_id)
    if with_messages:
        stmt = stmt.options(selectinload(Conversation.messages))
    conv = (await db.execute(stmt)).scalar_one_or_none()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversația nu a fost găsită.")
    return conv


@router.get("", response_model=list[ConversationOut])
async def list_conversations(
    db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    rows = await db.execute(
        select(Conversation)
        .where(Conversation.owner_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
        .limit(200)
    )
    return rows.scalars().all()


@router.post("", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_conversation(
    req: ConversationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conv = Conversation(
        owner_id=current_user.id,
        title=(req.title or "").strip() or DEFAULT_TITLE,
        document_ids=await own_document_ids(db, current_user.id, req.document_ids),
        project_id=await own_project_id(db, current_user.id, req.project_id),
    )
    db.add(conv)
    await db.commit()
    await db.refresh(conv)
    return conv


@router.get("/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(
    conversation_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await get_owned(db, current_user.id, conversation_id, with_messages=True)


@router.patch("/{conversation_id}", response_model=ConversationOut)
async def update_conversation(
    conversation_id: str,
    req: ConversationUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conv = await get_owned(db, current_user.id, conversation_id)
    if req.title is not None:
        conv.title = req.title.strip()
    if req.all_documents:
        conv.document_ids = None
    elif req.document_ids is not None:
        conv.document_ids = await own_document_ids(db, current_user.id, req.document_ids)
    if req.pinned is not None:
        conv.pinned = req.pinned
    if req.unread is not None:
        conv.unread = req.unread
    if req.archived is not None:
        conv.archived = req.archived
        if req.archived:
            conv.pinned = False  # o conversație arhivată nu mai stă fixată sus
    if req.section is not None:
        conv.section = req.section.strip() or None
    if req.project_id is not None:
        conv.project_id = await own_project_id(db, current_user.id, req.project_id)
    await db.commit()
    await db.refresh(conv)
    return conv


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conv = await get_owned(db, current_user.id, conversation_id)
    await db.delete(conv)
    await db.commit()
