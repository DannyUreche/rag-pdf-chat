# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Proiecte: grupează PDF-uri, instrucțiuni și conversații sub un nume."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Conversation, Project, User
from app.routers.conversations import own_document_ids
from app.schemas import ProjectCreate, ProjectOut, ProjectUpdate
from app.security import get_current_user

router = APIRouter(prefix="/projects", tags=["Projects"])


async def get_project(db: AsyncSession, user_id: str, project_id: str) -> Project:
    p = (await db.execute(select(Project).where(Project.id == project_id, Project.owner_id == user_id))).scalar_one_or_none()
    if p is None:
        raise HTTPException(status_code=404, detail="Proiectul nu a fost găsit.")
    return p


@router.get("", response_model=list[ProjectOut])
async def list_projects(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = await db.execute(select(Project).where(Project.owner_id == current_user.id).order_by(Project.name))
    return rows.scalars().all()


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    req: ProjectCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    p = Project(
        owner_id=current_user.id,
        name=req.name.strip(),
        description=(req.description or "").strip() or None,
        instructions=(req.instructions or "").strip() or None,
        document_ids=await own_document_ids(db, current_user.id, req.document_ids),
    )
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return p


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: str,
    req: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    p = await get_project(db, current_user.id, project_id)
    if req.name is not None:
        p.name = req.name.strip() or p.name
    if req.description is not None:
        p.description = req.description.strip() or None
    if req.instructions is not None:
        p.instructions = req.instructions.strip() or None
    if req.document_ids is not None:
        p.document_ids = await own_document_ids(db, current_user.id, req.document_ids)
    p.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(p)
    return p


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Șterge doar proiectul; conversațiile lui rămân, fără proiect."""
    p = await get_project(db, current_user.id, project_id)
    await db.execute(update(Conversation).where(Conversation.project_id == p.id).values(project_id=None))
    await db.delete(p)
    await db.commit()
