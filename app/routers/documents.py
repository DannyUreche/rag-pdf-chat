# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import os
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app import config, pdf_view
from app.celery_worker import enqueue_processing
from app.database import get_db
from app.models import Document, DocumentChunk, DocumentStatus, User
from app.repository import DocumentRepository
from app.schemas import DocumentResponse, PageHighlights, UploadResponse
from app.security import get_current_user

router = APIRouter(prefix="/documents", tags=["Documents"])
os.makedirs(config.UPLOAD_DIR, exist_ok=True)

PDF_MAGIC = b"%PDF-"


def _safe_name(filename: str) -> str:
    base = os.path.basename(filename or "document.pdf")
    return "".join(c if c.isalnum() or c in "._- " else "_" for c in base)[:150]


async def _get_owned(document_id: str, user: User, db: AsyncSession) -> Document:
    doc = await DocumentRepository(db).get_for_owner(document_id, user.id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Documentul nu a fost găsit.")
    return doc


@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_202_ACCEPTED)
async def upload_document(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Doar fișierele PDF sunt acceptate.")

    head = await file.read(len(PDF_MAGIC))
    if head != PDF_MAGIC:
        raise HTTPException(status_code=400, detail="Fișierul nu pare a fi un PDF valid.")

    doc_id = str(uuid.uuid4())
    file_path = os.path.join(config.UPLOAD_DIR, f"{doc_id}_{_safe_name(file.filename)}")
    max_bytes = config.MAX_UPLOAD_MB * 1024 * 1024
    size = len(head)
    try:
        with open(file_path, "wb") as buffer:
            buffer.write(head)
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(
                        status_code=413, detail=f"Fișierul depășește {config.MAX_UPLOAD_MB} MB."
                    )
                buffer.write(chunk)
    except HTTPException:
        os.remove(file_path)
        raise

    db_doc = Document(
        id=doc_id, filename=file.filename, file_path=file_path, owner_id=current_user.id,
        status=DocumentStatus.PENDING.value,
    )
    db.add(db_doc)
    await db.commit()

    # Trimitem procesarea către Celery (după commit, ca workerul să găsească documentul)
    db_doc.task_id = enqueue_processing(doc_id)
    await db.commit()

    return UploadResponse(
        document_id=doc_id,
        filename=file.filename,
        task_id=db_doc.task_id,
        status=db_doc.status,
        message="Fișier salvat. Procesarea și vectorizarea au început în fundal.",
    )


@router.get("", response_model=list[DocumentResponse])
async def list_documents(
    db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return await DocumentRepository(db).list_for_owner(current_user.id)


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await _get_owned(document_id, current_user, db)


@router.post("/{document_id}/reprocess", response_model=DocumentResponse, status_code=202)
async def reprocess_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = await _get_owned(document_id, current_user, db)
    if doc.status == DocumentStatus.PROCESSING.value:
        raise HTTPException(status_code=409, detail="Documentul este deja în procesare.")
    doc.status = DocumentStatus.PENDING.value
    doc.error_message = None
    await db.commit()
    doc.task_id = enqueue_processing(doc.id)
    await db.commit()
    await db.refresh(doc)
    return doc


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = await _get_owned(document_id, current_user, db)
    file_path = doc.file_path
    await db.delete(doc)  # fragmentele sunt șterse în cascadă (ON DELETE CASCADE)
    await db.commit()
    if file_path and os.path.exists(file_path):
        os.remove(file_path)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _readable_file(doc: Document) -> str:
    if not doc.file_path or not os.path.exists(doc.file_path):
        raise HTTPException(status_code=410, detail="Fișierul PDF nu mai este disponibil pe server.")
    return doc.file_path


@router.get("/{document_id}/file")
async def download_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = await _get_owned(document_id, current_user, db)
    return FileResponse(_readable_file(doc), media_type="application/pdf", filename=doc.filename,
                        content_disposition_type="inline")


@router.get("/{document_id}/pages/{page_number}/image")
async def page_image(
    document_id: str,
    page_number: int,
    zoom: float = Query(1.6, ge=0.5, le=3.0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Pagina randată ca PNG (pentru vizualizatorul din dreapta)."""
    doc = await _get_owned(document_id, current_user, db)
    try:
        png = await run_in_threadpool(pdf_view.render_page_png, _readable_file(doc), page_number, zoom)
    except IndexError:
        raise HTTPException(status_code=404, detail="Pagina nu există.") from None
    return Response(content=png, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@router.get("/{document_id}/pages/{page_number}/highlights", response_model=PageHighlights)
async def page_highlights(
    document_id: str,
    page_number: int,
    chunk_id: str | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Dimensiunile paginii și zonele fragmentului `chunk_id`, de colorat cu galben."""
    doc = await _get_owned(document_id, current_user, db)
    text = None
    if chunk_id:
        chunk = await db.get(DocumentChunk, chunk_id)
        if chunk is not None and chunk.document_id == doc.id:
            text = chunk.text_content
    try:
        return await run_in_threadpool(pdf_view.highlight_rects, _readable_file(doc), page_number, text)
    except IndexError:
        raise HTTPException(status_code=404, detail="Pagina nu există.") from None
