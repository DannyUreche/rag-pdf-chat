# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import asyncio

from sqlalchemy import text

import app.models  # noqa: F401  Încarcă modelele pentru ca Base să le recunoască
from app.database import Base, engine


# Coloane adăugate după prima versiune a schemei. create_all() nu modifică tabelele
# existente, așa că le adăugăm explicit pentru bazele de date create de versiunea veche.
SCHEMA_UPGRADES = [
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS status VARCHAR NOT NULL DEFAULT 'pending'",
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS error_message TEXT",
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS num_pages INTEGER",
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS num_chunks INTEGER",
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS task_id VARCHAR",
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS embedding_model VARCHAR",
    "ALTER TABLE documents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now()",
    "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS page_number INTEGER",
    "ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE conversations ADD COLUMN IF NOT EXISTS unread BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE conversations ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE conversations ADD COLUMN IF NOT EXISTS section VARCHAR(60)",
    "ALTER TABLE conversations ADD COLUMN IF NOT EXISTS project_id VARCHAR REFERENCES projects(id) ON DELETE SET NULL",
    "CREATE INDEX IF NOT EXISTS ix_conversations_project_id ON conversations (project_id)",
    "CREATE INDEX IF NOT EXISTS ix_documents_owner_id ON documents (owner_id)",
    "CREATE INDEX IF NOT EXISTS ix_document_chunks_document_id ON document_chunks (document_id)",
    "CREATE INDEX IF NOT EXISTS ix_document_chunks_embedding_hnsw ON document_chunks "
    "USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)",
]


async def init_models() -> None:
    async with engine.begin() as conn:
        # Activăm extensia vector în PostgreSQL
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
        # Creăm toate tabelele (și indexul HNSW) definite în models.py
        await conn.run_sync(Base.metadata.create_all)
        for statement in SCHEMA_UPGRADES:
            await conn.execute(text(statement))
    await _enable_iterative_scan()


async def _enable_iterative_scan() -> None:
    """pgvector >= 0.8: când căutarea HNSW e filtrată (doar documentele utilizatorului),
    indexul continuă să caute până găsește destule rezultate, în loc să întoarcă prea puține
    sau să cadă pe o scanare completă a tabelului."""
    try:
        async with engine.begin() as conn:
            db = (await conn.execute(text("SELECT current_database()"))).scalar()
            await conn.execute(
                text(f'ALTER DATABASE "{db}" SET hnsw.iterative_scan = strict_order')
            )
    except Exception:  # noqa: BLE001 - versiune pgvector mai veche sau lipsă drepturi
        pass


if __name__ == "__main__":
    asyncio.run(init_models())
    print("Baza de date a fost inițializată cu succes și extensia pgvector este activă!")
