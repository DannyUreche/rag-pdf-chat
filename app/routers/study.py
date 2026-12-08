# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import logging
import re

import httpx

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app import config, rag, study
from app.database import get_db
from app.models import Document, StudyAttempt, StudyTest, User
from app.routers.conversations import own_document_ids
from app.schemas import (
    AttemptCreate,
    AttemptResult,
    StudyRequest,
    StudyResponse,
    TestCreate,
    TestDetail,
    TestSummary,
)
from app.security import get_current_user

logger = logging.getLogger(__name__)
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


# --- Teste salvate ---
def _summary(test: StudyTest) -> dict:
    scores = [a.score for a in test.attempts]
    return dict(
        id=test.id, number=test.number, title=test.title, difficulty=test.difficulty,
        num_questions=len(test.questions), document_ids=test.document_ids, created_at=test.created_at,
        attempts=len(scores), best_score=max(scores) if scores else None,
        last_score=scores[-1] if scores else None,
    )


def _detail(test: StudyTest) -> TestDetail:
    return TestDetail(**_summary(test), questions=test.questions, history=test.attempts)


async def _owned_test(db: AsyncSession, user_id: str, test_id: str) -> StudyTest:
    test = (
        await db.execute(
            select(StudyTest)
            .where(StudyTest.id == test_id, StudyTest.owner_id == user_id)
            .options(selectinload(StudyTest.attempts))
        )
    ).scalar_one_or_none()
    if test is None:
        raise HTTPException(status_code=404, detail="Testul nu a fost găsit.")
    return test


@router.get("/tests", response_model=list[TestSummary])
async def list_tests(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = await db.execute(
        select(StudyTest)
        .where(StudyTest.owner_id == current_user.id)
        .options(selectinload(StudyTest.attempts))
        .order_by(StudyTest.created_at.desc())
        .limit(200)
    )
    return [_summary(t) for t in rows.scalars()]


@router.post("/tests", response_model=TestDetail, status_code=status.HTTP_201_CREATED)
async def create_test(
    req: TestCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generează un test nou (ușor / mediu / greu, 5–20 întrebări) și îl salvează ca „Test N”."""
    doc_ids = await own_document_ids(db, current_user.id, req.document_ids)
    try:
        questions = await study.generate_test(
            db, current_user.id, doc_ids, req.difficulty, req.num_questions
        )
    except study.StudyError as exc:
        logger.warning("Testul nu a putut fi generat: %s", exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    last = await db.scalar(select(func.max(StudyTest.number)).where(StudyTest.owner_id == current_user.id))
    number = (last or 0) + 1
    test = StudyTest(
        owner_id=current_user.id, number=number, title=f"Test {number}", difficulty=req.difficulty,
        document_ids=doc_ids, questions=[q.model_dump() for q in questions],
    )
    db.add(test)
    await db.commit()
    return _detail(await _owned_test(db, current_user.id, test.id))


@router.get("/tests/{test_id}", response_model=TestDetail)
async def get_test(
    test_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return _detail(await _owned_test(db, current_user.id, test_id))


@router.get("/tests/{test_id}/report", response_class=Response)
async def test_report(
    test_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Raportul PDF al testului (întrebări, răspunsuri, explicații, istoricul punctajelor), făcut de serviciul Java."""
    if not config.REPORTS_URL:
        raise HTTPException(status_code=503, detail="Rapoartele PDF nu sunt pornite pe acest server.")
    test = await _owned_test(db, current_user.id, test_id)
    names: list[str] = []
    if test.document_ids:
        rows = await db.execute(
            select(Document.id, Document.filename).where(
                Document.owner_id == current_user.id, Document.id.in_(test.document_ids)
            )
        )
        by_id = dict(rows.tuples().all())
        names = [by_id[i] for i in test.document_ids if i in by_id]
    payload = _detail(test).model_dump(mode="json") | {"documents": names}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            res = await client.post(f"{config.REPORTS_URL}/reports/test", json=payload)
            res.raise_for_status()
    except httpx.HTTPError as exc:
        logger.warning("Serviciul de rapoarte nu a răspuns: %s", exc)
        raise HTTPException(status_code=503, detail="Serviciul de rapoarte nu răspunde. Încearcă din nou puțin mai târziu.") from exc
    name = re.sub(r"[^\w-]+", "-", test.title).strip("-").lower() or "test"
    return Response(
        content=res.content, media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="raport-{name}.pdf"'},
    )


@router.post("/tests/{test_id}/attempts", response_model=AttemptResult, status_code=status.HTTP_201_CREATED)
async def submit_attempt(
    test_id: str,
    req: AttemptCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Corectează răspunsurile pe server și salvează punctajul din 100."""
    test = await _owned_test(db, current_user.id, test_id)
    answers, correct, wrong = study.grade(test.questions, req.answers)
    attempt = StudyAttempt(
        test_id=test.id, answers=answers, correct=correct, total=len(test.questions),
        score=study.score_of(correct, len(test.questions)),
    )
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)
    return AttemptResult(
        id=attempt.id, answers=attempt.answers, correct=attempt.correct, total=attempt.total,
        score=attempt.score, created_at=attempt.created_at, wrong=wrong,
    )


@router.delete("/tests/{test_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_test(
    test_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    await db.delete(await _owned_test(db, current_user.id, test_id))
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
