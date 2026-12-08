# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import or_, select, text

from app import config
from app.database import async_session_maker, engine
from app.models import Document, DocumentStatus
from app.init_db import init_models
from app.routers import auth, chat, conversations, documents, projects, speech, study, users

STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")
logger = logging.getLogger(__name__)


async def reprocess_outdated_documents() -> None:
    """Documentele vectorizate cu alt model de embeddings nu pot fi comparate cu întrebările
    vectorizate cu modelul curent, așa că le trimitem din nou la procesare."""
    from app.celery_worker import enqueue_processing

    try:
        async with async_session_maker() as db:
            docs = (
                await db.execute(
                    select(Document).where(
                        Document.status == DocumentStatus.COMPLETED.value,
                        or_(
                            Document.embedding_model.is_(None),
                            Document.embedding_model != config.EMBEDDING_MODEL,
                        ),
                    )
                )
            ).scalars().all()
            for doc in docs:
                doc.status = DocumentStatus.PENDING.value
                await db.commit()
                doc.task_id = enqueue_processing(doc.id)
                await db.commit()
            if docs:
                logger.warning("Reprocesez %d documente cu modelul %s", len(docs), config.EMBEDDING_MODEL)
    except Exception:  # noqa: BLE001 - pornirea API-ului nu trebuie să eșueze din cauza asta
        logger.exception("Nu am putut programa reprocesarea documentelor")


async def warmup() -> None:
    """Încarcă modelul de embeddings și LLM-ul local în fundal, ca prima întrebare să fie rapidă."""
    from app import rag
    from app.embeddings import embed_query

    try:
        await run_in_threadpool(embed_query, "warmup")
    except Exception:  # noqa: BLE001 - încălzirea e opțională
        logger.exception("Nu am putut încărca modelul de embeddings la pornire")
    await rag.warmup_ollama()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if os.getenv("AUTO_INIT_DB", "true").lower() == "true":
        await init_models()
        await reprocess_outdated_documents()
    warmup_task = asyncio.create_task(warmup()) if config.WARMUP_ON_STARTUP else None
    yield
    if warmup_task:
        warmup_task.cancel()
    await engine.dispose()


app = FastAPI(
    title="RAG PDF Chat API",
    description="API asincron pentru procesare de documente, căutare semantică vectorială și chat cu PDF-uri.",
    version="1.0.0",
    contact={"name": "Daniel George Ureche"},
    license_info={"name": "© 2026 Daniel George Ureche. All rights reserved."},
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(documents.router)
app.include_router(chat.router)
app.include_router(conversations.router)
app.include_router(projects.router)
app.include_router(study.router)
app.include_router(speech.router)


# Frontendul (TypeScript, în frontend/) e compilat de Vite în app/static: index.html + assets/
_ASSETS_DIR = os.path.join(STATIC_DIR, "assets")
if os.path.isdir(_ASSETS_DIR):
    app.mount("/assets", StaticFiles(directory=_ASSETS_DIR), name="assets")


@app.get("/", include_in_schema=False)
async def index():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.get("/health", tags=["System"])
async def health_check():
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception:  # noqa: BLE001
        db_status = "unavailable"
    return {"status": "ok" if db_status == "ok" else "degraded", "database": db_status}
