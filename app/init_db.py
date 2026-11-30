import asyncio

from sqlalchemy import text

import app.models  # noqa: F401  Încarcă modelele pentru ca Base să le recunoască
from app.database import Base, engine


async def init_models() -> None:
    async with engine.begin() as conn:
        # Activăm extensia vector în PostgreSQL
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
        # Creăm toate tabelele (și indexul HNSW) definite în models.py
        await conn.run_sync(Base.metadata.create_all)


if __name__ == "__main__":
    asyncio.run(init_models())
    print("Baza de date a fost inițializată cu succes și extensia pgvector este activă!")
