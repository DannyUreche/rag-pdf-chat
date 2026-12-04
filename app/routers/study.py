from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app import rag, study
from app.database import get_db
from app.models import User
from app.schemas import StudyRequest, StudyResponse
from app.security import get_current_user

router = APIRouter(prefix="/study", tags=["Study"])


@router.post("/generate", response_model=StudyResponse)
async def generate_study_set(
    req: StudyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Flashcard-uri și quiz cu variante multiple, generate din documentele utilizatorului."""
    try:
        cards, quiz = await study.generate(
            db, current_user.id, req.document_ids, req.num_cards, req.num_questions
        )
    except study.StudyError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return StudyResponse(flashcards=cards, quiz=quiz, model=rag.model_name())
