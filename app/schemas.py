# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


# --- User ---
class UserBase(BaseModel):
    email: EmailStr


class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=128)


class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)

    id: str
    created_at: datetime


# --- Autentificare ---
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# --- Documente ---
class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    status: str
    error_message: str | None = None
    num_pages: int | None = None
    num_chunks: int | None = None
    created_at: datetime
    updated_at: datetime | None = None


class UploadResponse(BaseModel):
    document_id: str
    filename: str
    task_id: str
    status: str
    message: str


# --- Căutare & Chat ---
class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)
    document_ids: list[str] | None = None


class ChunkResult(BaseModel):
    chunk_id: str
    document_id: str
    filename: str
    page_number: int | None
    chunk_index: int
    text: str
    score: float  # similaritate cosinus (1 = identic)


class SearchResponse(BaseModel):
    query: str
    results: list[ChunkResult]


class ChatTurn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    top_k: int = Field(default=5, ge=1, le=20)
    document_ids: list[str] | None = None
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)
    # Conversația în care se salvează schimbul. La /chat/stream, fără ea (și cu save=True)
    # se creează automat una nouă, cu documentele din `document_ids`.
    conversation_id: str | None = None
    project_id: str | None = None  # proiectul conversației noi create la /chat/stream
    save: bool = True


class ChatResponse(BaseModel):
    answer: str
    sources: list[ChunkResult]
    model: str | None = None


# --- Mod studiu ---
class StudyRequest(BaseModel):
    document_ids: list[str] | None = None
    num_cards: int = Field(default=8, ge=3, le=15)
    num_questions: int = Field(default=5, ge=2, le=10)


class StudySource(BaseModel):
    document_id: str
    filename: str
    page_number: int | None


class Flashcard(BaseModel):
    question: str
    answer: str
    options: list[str] = []  # 4 variante de ales pe fața cardului (goală = card clasic)
    correct: int | None = None  # indexul variantei corecte
    source: StudySource | None = None


class QuizQuestion(BaseModel):
    question: str
    options: list[str]
    answer: int  # indexul variantei corecte
    explanation: str = ""
    source: StudySource | None = None


class StudyResponse(BaseModel):
    flashcards: list[Flashcard]
    quiz: list[QuizQuestion]
    model: str | None = None


class TranscriptionResponse(BaseModel):
    text: str
    language: str | None = None


# --- Conversații salvate ---
class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    instructions: str | None = Field(default=None, max_length=4000)
    document_ids: list[str] | None = None


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=300)  # "" = șterge
    instructions: str | None = Field(default=None, max_length=4000)  # "" = șterge
    document_ids: list[str] | None = None  # [] = niciun document


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: str | None = None
    instructions: str | None = None
    document_ids: list[str] = []
    created_at: datetime
    updated_at: datetime

    @field_validator("document_ids", mode="before")
    @classmethod
    def _none_is_empty(cls, v):
        return v or []


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    project_id: str | None = None
    document_ids: list[str] | None = None


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    document_ids: list[str] | None = None
    all_documents: bool = False  # True = caută din nou în toate documentele
    pinned: bool | None = None
    unread: bool | None = None
    archived: bool | None = None
    section: str | None = Field(default=None, max_length=60)  # "" = scoate din secțiune
    project_id: str | None = None  # "" = scoate din proiect


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    document_ids: list[str] | None = None
    pinned: bool = False
    unread: bool = False
    archived: bool = False
    section: str | None = None
    project_id: str | None = None
    created_at: datetime
    updated_at: datetime


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    role: str
    content: str
    sources: list[dict] | None = None
    created_at: datetime


class ConversationDetail(ConversationOut):
    messages: list[MessageOut] = []


class PageHighlights(BaseModel):
    page: int
    page_count: int
    width: float
    height: float
    rects: list[list[float]]  # [x0, y0, x1, y1], relative la pagină (0..1)


# --- Teste salvate (mod studiu) ---
Difficulty = Literal["usor", "mediu", "greu"]


class TestCreate(BaseModel):
    document_ids: list[str] | None = None
    difficulty: Difficulty = "mediu"
    num_questions: Literal[5, 10, 15, 20] = 10


class AttemptCreate(BaseModel):
    answers: list[int | None] = Field(max_length=50)


class AttemptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    answers: list[int | None]
    correct: int
    total: int
    score: int  # din 100
    created_at: datetime


class AttemptResult(AttemptOut):
    wrong: list[int]  # indicii întrebărilor greșite sau sărite


class TestSummary(BaseModel):
    id: str
    number: int
    title: str
    difficulty: str
    num_questions: int
    document_ids: list[str] | None = None
    created_at: datetime
    attempts: int = 0
    best_score: int | None = None
    last_score: int | None = None


class TestDetail(TestSummary):
    questions: list[QuizQuestion]
    history: list[AttemptOut] = []
