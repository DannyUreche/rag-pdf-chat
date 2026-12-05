"""Mod studiu: generează flashcard-uri și un quiz din fragmente reprezentative ale documentelor."""
import json
import logging
import random

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app import rag
from app.models import Document, DocumentChunk, DocumentStatus
from app.schemas import Flashcard, QuizQuestion, StudySource

logger = logging.getLogger(__name__)

MAX_EXCERPTS = 10
MAX_EXCERPT_CHARS = 900

STUDY_SYSTEM_PROMPT = """You create study material from excerpts of the user's documents.

Each excerpt is labelled [n] with its file name and page. Using ONLY facts stated in the excerpts:
- write flashcards: a short question, a concise answer (1-2 sentences) for the back of the card, and
  exactly 4 short answer options (one correct, three plausible but wrong) to choose from on the front;
- write multiple-choice quiz questions with exactly 4 options, one of them correct, and plausible
  wrong options; add a one-sentence explanation of why the answer is correct.
Cover different excerpts instead of repeating the same fact. Write every question, answer, option
and explanation in the language of the excerpts (usually Romanian, even when diacritics are missing).
Reply with a single JSON object and nothing else, in this exact shape:
{"flashcards": [{"question": "...", "answer": "...", "options": ["...", "...", "...", "..."],
                 "correct": 0, "source": 1}],
 "quiz": [{"question": "...", "options": ["...", "...", "...", "..."], "answer": 0,
           "explanation": "...", "source": 1}]}
"source" is the number of the excerpt the item is based on; in the quiz "answer", and in flashcards
"correct", is the index (0-3) of the correct option."""


class StudyError(Exception):
    """Mesaj pentru utilizator când materialul de studiu nu poate fi generat."""


def spread_indices(total: int, count: int) -> list[int]:
    """`count` poziții distribuite uniform în [0, total), ca fragmentele să acopere tot documentul."""
    if total <= 0 or count <= 0:
        return []
    if count >= total:
        return list(range(total))
    step = total / count
    return sorted({int(step * i + step / 2) for i in range(count)})


async def pick_excerpts(
    db: AsyncSession, owner_id: str, document_ids: list[str] | None
) -> list[tuple[DocumentChunk, str]]:
    stmt = select(Document).where(
        Document.owner_id == owner_id, Document.status == DocumentStatus.COMPLETED.value
    )
    if document_ids:
        stmt = stmt.where(Document.id.in_(document_ids))
    docs = [d for d in (await db.execute(stmt.order_by(Document.created_at))).scalars() if d.num_chunks]
    if not docs:
        return []
    docs = docs[:MAX_EXCERPTS]
    per_doc = max(1, MAX_EXCERPTS // len(docs))
    wanted = [(d.id, i) for d in docs for i in spread_indices(d.num_chunks, per_doc)]
    names = {d.id: d.filename for d in docs}
    rows = (
        await db.execute(
            select(DocumentChunk).where(
                tuple_(DocumentChunk.document_id, DocumentChunk.chunk_index).in_(wanted)
            )
        )
    ).scalars().all()
    order = {key: n for n, key in enumerate(wanted)}
    rows = sorted(rows, key=lambda c: order[(c.document_id, c.chunk_index)])
    return [(c, names[c.document_id]) for c in rows]


def build_study_prompt(
    excerpts: list[tuple[DocumentChunk, str]], num_cards: int, num_questions: int
) -> list[dict]:
    parts = []
    for i, (chunk, filename) in enumerate(excerpts, start=1):
        page = f", page {chunk.page_number}" if chunk.page_number else ""
        parts.append(f"[{i}] ({filename}{page})\n{chunk.text_content[:MAX_EXCERPT_CHARS]}")
    request = (
        f"<excerpts>\n{chr(10).join(parts)}\n</excerpts>\n\n"
        f"Create {num_cards} flashcards and {num_questions} quiz questions, "
        "in the same language as the excerpts."
    )
    return [{"role": "user", "content": request}]


def _extract_json(text: str) -> dict:
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object")
    data = json.loads(text[start : end + 1])
    if not isinstance(data, dict):
        raise ValueError("not an object")
    return data


def shuffled_choices(raw_options, raw_correct) -> tuple[list[str], int | None]:
    """Variantele unui flashcard, amestecate (modelele pun des varianta corectă prima).
    Fără exact 4 variante valide, cardul rămâne unul clasic, fără variante."""
    options = [str(o).strip() for o in raw_options or [] if str(o).strip()] if isinstance(raw_options, list) else []
    try:
        correct = int(raw_correct)
    except (TypeError, ValueError):
        return [], None
    if len(options) != 4 or not 0 <= correct < 4 or len({o.lower() for o in options}) != 4:
        return [], None
    right = options[correct]
    random.shuffle(options)
    return options, options.index(right)


def parse_study(
    text: str, excerpts: list[tuple[DocumentChunk, str]]
) -> tuple[list[Flashcard], list[QuizQuestion]]:
    try:
        data = _extract_json(text)
    except (ValueError, json.JSONDecodeError) as exc:
        # Erorile furnizorului LLM ajung aici ca text între paranteze drepte.
        if text.strip().startswith("["):
            raise StudyError(text.strip().strip("[]")) from exc
        raise StudyError("Modelul nu a returnat un quiz valid. Încearcă din nou.") from exc

    def source(raw) -> StudySource | None:
        try:
            chunk, filename = excerpts[int(raw) - 1]
        except (TypeError, ValueError, IndexError):
            return None
        return StudySource(document_id=chunk.document_id, filename=filename, page_number=chunk.page_number)

    def clean(value) -> str:
        return str(value).strip() if value is not None else ""

    cards = []
    for item in data.get("flashcards") or []:
        if isinstance(item, dict) and clean(item.get("question")) and clean(item.get("answer")):
            options, correct = shuffled_choices(item.get("options"), item.get("correct"))
            cards.append(Flashcard(
                question=clean(item["question"]), answer=clean(item["answer"]),
                options=options, correct=correct, source=source(item.get("source")),
            ))

    quiz = []
    for item in data.get("quiz") or []:
        if not isinstance(item, dict):
            continue
        options = [clean(o) for o in item.get("options") or [] if clean(o)]
        try:
            answer = int(item.get("answer"))
        except (TypeError, ValueError):
            continue
        if clean(item.get("question")) and len(options) >= 2 and 0 <= answer < len(options):
            quiz.append(QuizQuestion(
                question=clean(item["question"]), options=options, answer=answer,
                explanation=clean(item.get("explanation")), source=source(item.get("source")),
            ))

    if not cards and not quiz:
        raise StudyError("Modelul nu a returnat un quiz valid. Încearcă din nou.")
    return cards, quiz


async def generate(
    db: AsyncSession, owner_id: str, document_ids: list[str] | None, num_cards: int, num_questions: int
) -> tuple[list[Flashcard], list[QuizQuestion]]:
    if not rag.llm_configured():
        raise StudyError(rag.NOT_CONFIGURED_MSG.split(". ")[0] + ".")
    excerpts = await pick_excerpts(db, owner_id, document_ids)
    if not excerpts:
        raise StudyError("Nu există documente procesate din care să fac un quiz.")
    text = await rag.complete(
        build_study_prompt(excerpts, num_cards, num_questions), STUDY_SYSTEM_PROMPT, json_mode=True
    )
    return parse_study(text, excerpts)
