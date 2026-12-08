# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import declarative_base

from app.config import DATABASE_URL

# Motorul asincron folosit de FastAPI
engine = create_async_engine(DATABASE_URL, echo=False, pool_pre_ping=True)

async_session_maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

Base = declarative_base()


# Dependency pentru rutele FastAPI
async def get_db():
    async with async_session_maker() as session:
        yield session
