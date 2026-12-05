from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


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
