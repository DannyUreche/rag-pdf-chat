# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Worker Celery: extrage textul din PDF, generează embeddings și le salvează în pgvector.

Pornire:  celery -A app.celery_worker.celery_app worker --loglevel=info
"""
import logging
from datetime import datetime, timezone

import os

from celery import Celery
from celery.signals import worker_process_init
from sqlalchemy import create_engine, delete
from sqlalchemy.orm import Session, sessionmaker

from app import config
from app.chunking import chunk_pages, extract_pages
from app.models import Document, DocumentChunk, DocumentStatus

logger = logging.getLogger(__name__)

celery_app = Celery("pdf_worker", broker=config.REDIS_URL, backend=config.REDIS_URL)
celery_app.conf.update(
    task_track_started=True,
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    worker_prefetch_multiplier=1,
    task_acks_late=True,
)



@worker_process_init.connect
def _limit_cpu_threads(**_):
    """Fiecare proces al workerului primește o parte egală din nuclee. Altfel, cu
    --concurrency=2, ambele procese încearcă să folosească toate nucleele și se încurcă reciproc."""
    try:
        import torch

        concurrency = max(1, int(os.getenv("WORKER_CONCURRENCY", "2")))
        torch.set_num_threads(max(1, (os.cpu_count() or 1) // concurrency))
    except Exception:  # noqa: BLE001
        logger.warning("Nu am putut seta numărul de fire pentru torch", exc_info=True)


# Workerul este sincron, deci folosim un engine sincron (psycopg2). Astfel evităm
# problemele cu event loop-uri asyncio create/distruse la fiecare task.
_sync_engine = None
_SessionLocal: sessionmaker | None = None


def get_sync_session() -> Session:
    global _sync_engine, _SessionLocal
    if _SessionLocal is None:
        _sync_engine = create_engine(config.SYNC_DATABASE_URL, pool_pre_ping=True)
        _SessionLocal = sessionmaker(bind=_sync_engine, expire_on_commit=False)
    return _SessionLocal()


def _set_status(session: Session, doc: Document, status: DocumentStatus, **fields) -> None:
    doc.status = status.value
    doc.updated_at = datetime.now(timezone.utc)
    for key, value in fields.items():
        setattr(doc, key, value)
    session.commit()


def process_document(document_id: str, session: Session, embed_fn=None) -> dict:
    """Logica de procesare, separată de Celery pentru a putea fi testată direct."""
    if embed_fn is None:
        from app.embeddings import embed_texts as embed_fn

    doc = session.get(Document, document_id)
    if doc is None:
        return {"status": "failed", "document_id": document_id, "error": "Document inexistent"}

    _set_status(session, doc, DocumentStatus.PROCESSING, error_message=None)
    try:
        pages = extract_pages(doc.file_path)
        chunks = chunk_pages(pages, config.CHUNK_SIZE, config.CHUNK_OVERLAP)
        if not chunks:
            raise ValueError(
                "Nu s-a putut extrage text din PDF (posibil document scanat, fără strat de text)."
            )
        logger.info("Documentul %s: %d pagini, %d fragmente", document_id, len(pages), len(chunks))

        embeddings = embed_fn([c.text for c in chunks])

        # Re-procesare idempotentă: ștergem eventualele fragmente vechi
        session.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document_id))
        session.add_all(
            DocumentChunk(
                document_id=document_id,
                chunk_index=c.index,
                page_number=c.page_number,
                text_content=c.text,
                embedding=emb,
            )
            for c, emb in zip(chunks, embeddings)
        )
        _set_status(
            session, doc, DocumentStatus.COMPLETED, num_pages=len(pages), num_chunks=len(chunks),
            embedding_model=config.EMBEDDING_MODEL,
        )
        return {"status": "completed", "document_id": document_id, "chunks_saved": len(chunks)}
    except Exception as exc:  # noqa: BLE001 - salvăm orice eroare pe document
        session.rollback()
        logger.exception("Procesare eșuată pentru %s", document_id)
        doc = session.get(Document, document_id)
        if doc is not None:
            _set_status(session, doc, DocumentStatus.FAILED, error_message=str(exc)[:1000])
        return {"status": "failed", "document_id": document_id, "error": str(exc)}


_inline_executor = None


def _process_inline(document_id: str) -> None:
    with get_sync_session() as session:
        process_document(document_id, session)


def enqueue_processing(document_id: str) -> str:
    """Pornește procesarea în fundal: prin Celery sau, cu INLINE_PROCESSING=true,
    într-un fir de execuție din procesul API-ului (un PDF pe rând)."""
    global _inline_executor
    if config.INLINE_PROCESSING:
        from concurrent.futures import ThreadPoolExecutor

        if _inline_executor is None:
            _inline_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="pdf")
        _inline_executor.submit(_process_inline, document_id)
        return f"inline-{document_id}"
    return process_pdf_task.delay(document_id).id


@celery_app.task(bind=True, name="process_pdf")
def process_pdf_task(self, document_id: str):
    with get_sync_session() as session:
        return process_document(document_id, session)
