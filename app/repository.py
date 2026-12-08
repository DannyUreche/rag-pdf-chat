# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Document, User
from app.schemas import UserCreate
from app.security import get_password_hash, verify_password


class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_email(self, email: str) -> User | None:
        result = await self.session.execute(select(User).where(User.email == email.lower()))
        return result.scalar_one_or_none()

    async def get_by_id(self, user_id: str) -> User | None:
        return await self.session.get(User, user_id)

    async def create(self, user_in: UserCreate) -> User:
        db_user = User(email=user_in.email.lower(), hashed_password=get_password_hash(user_in.password))
        self.session.add(db_user)
        await self.session.commit()
        await self.session.refresh(db_user)
        return db_user

    async def authenticate(self, email: str, password: str) -> User | None:
        user = await self.get_by_email(email)
        if user and verify_password(password, user.hashed_password):
            return user
        return None


class DocumentRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_for_owner(self, owner_id: str) -> list[Document]:
        result = await self.session.execute(
            select(Document).where(Document.owner_id == owner_id).order_by(Document.created_at.desc())
        )
        return list(result.scalars().all())

    async def get_for_owner(self, document_id: str, owner_id: str) -> Document | None:
        result = await self.session.execute(
            select(Document).where(Document.id == document_id, Document.owner_id == owner_id)
        )
        return result.scalar_one_or_none()
