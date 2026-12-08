# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Mod studiu: generează flashcard-uri și un quiz din fragmente reprezentative ale documentelor."""
import asyncio
import difflib
import json
import logging
import random
import re

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app import rag
from app.models import Document, DocumentChunk, DocumentStatus
from app.schemas import Flashcard, QuizQuestion, StudySource

logger = logging.getLogger(__name__)

MAX_EXCERPTS = 10
MAX_EXCERPT_CHARS = 900

# Modelele inventează ușor forme greșite în română (ex. „ieduri” în loc de „iezi”).
LANGUAGE_RULES = """Language quality matters as much as correctness. Write correct, natural, grammatical text
with proper diacritics (ă, â, î, ș, ț for Romanian). Copy names, nouns and their plural or inflected
forms exactly as the excerpts spell them; never build a word form yourself that does not appear in the
excerpts (if the text says "iezi", write "iezi", never "ieduri"). Prefer the wording of the text itself
for the correct option, and phrase the wrong options in the same style."""

STUDY_SYSTEM_PROMPT = """You create study material from excerpts of the user's documents.

Each excerpt is labelled [n] with its file name and page. Using ONLY facts stated in the excerpts:
- write flashcards: a short question, a concise answer (1-2 sentences) for the back of the card, and
  exactly 4 short answer options (one correct, three plausible but wrong) to choose from on the front;
- write multiple-choice quiz questions with exactly 4 options, one of them correct, and plausible
  wrong options; add a one-sentence explanation of why the answer is correct.
Cover different excerpts instead of repeating the same fact. Write every question, answer, option
and explanation in the language of the excerpts (usually Romanian, even when diacritics are missing).
""" + LANGUAGE_RULES + """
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
    db: AsyncSession, owner_id: str, document_ids: list[str] | None, limit: int = MAX_EXCERPTS
) -> list[tuple[DocumentChunk, str]]:
    stmt = select(Document).where(
        Document.owner_id == owner_id, Document.status == DocumentStatus.COMPLETED.value
    )
    if document_ids:
        stmt = stmt.where(Document.id.in_(document_ids))
    docs = [d for d in (await db.execute(stmt.order_by(Document.created_at))).scalars() if d.num_chunks]
    if not docs:
        return []
    docs = docs[:limit]
    per_doc = max(1, limit // len(docs))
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


DIFFICULTY_RULES = {
    "usor": "EASY: ask about facts stated directly and explicitly in one excerpt (who, what, when, "
            "definitions). Wrong options are clearly different from the right one.",
    "mediu": "MEDIUM: test understanding rather than word-for-word recall (cause, purpose, meaning, "
             "consequence). Wrong options are plausible and come from the same topic.",
    "greu": "HARD: require inference, comparing or combining details, exact numbers, names or "
            "exceptions. Wrong options are very close to the right one and differ in a precise detail.",
}

TEST_SYSTEM_PROMPT = """You write a multiple-choice test from excerpts of the user's documents.

Each excerpt is labelled [n] with its file name and page. Using ONLY facts stated in the excerpts,
write exactly the number of questions requested, each with exactly 4 distinct options of which
exactly one is correct, and a one-sentence explanation of why it is correct.
Difficulty: {rules}
Spread the questions over different excerpts and never ask the same thing twice. Write every
question, option and explanation in the language of the excerpts (usually Romanian, even when
diacritics are missing). Do not write "all of the above" or "none of the above". In the explanation
state the fact directly: never mention the excerpts or their numbers.
{language}
Reply with a single JSON object and nothing else, in this exact shape:
{{"questions": [{{"question": "...", "options": ["...", "...", "...", "..."], "answer": 0,
                 "explanation": "...", "source": 1}}]}}
"answer" is the index (0-3) of the correct option; "source" is the number of the excerpt used."""

TEST_EXCERPT_CHARS = 700


def build_test_prompt(excerpts: list[tuple[DocumentChunk, str]], num_questions: int) -> list[dict]:
    parts = []
    for i, (chunk, filename) in enumerate(excerpts, start=1):
        page = f", page {chunk.page_number}" if chunk.page_number else ""
        parts.append(f"[{i}] ({filename}{page})\n{chunk.text_content[:TEST_EXCERPT_CHARS]}")
    request = (
        f"<excerpts>\n{chr(10).join(parts)}\n</excerpts>\n\n"
        f"Write exactly {num_questions} questions, in the same language as the excerpts."
    )
    return [{"role": "user", "content": request}]


def _strip_refs(text: str) -> str:
    """Scoate trimiterile la fragmente („[2]”, „Excerptul [1] spune că”) din explicații."""
    text = re.sub(r"^\s*(?:(?:Ex|Exc)erpt(?:ul)?|Fragmentul|Excerpt)\s*\[\d+\]\s*(?:spune|precizează|specifică|menționează|arată|indică)?\s*(?:clar\s*)?(?:că\s*)?", "", text.strip(), flags=re.I)
    text = re.sub(r"\s*[\[【]\d{1,2}[\]】]", "", text).strip()
    return text[:1].upper() + text[1:]


def parse_test(
    text: str, excerpts: list[tuple[DocumentChunk, str]], num_questions: int
) -> list[QuizQuestion]:
    """Întrebările valide (4 variante distincte, răspuns valid), cu variantele amestecate."""
    try:
        data = _extract_json(text)
    except (ValueError, json.JSONDecodeError) as exc:
        if text.strip().startswith("["):
            raise StudyError(text.strip().strip("[]")) from exc
        raise StudyError("Modelul nu a returnat un test valid. Încearcă din nou.") from exc

    questions, seen = [], set()
    for item in data.get("questions") or []:
        if not isinstance(item, dict):
            continue
        question = str(item.get("question") or "").strip()
        options, answer = shuffled_choices(item.get("options"), item.get("answer"))
        if not question or answer is None or question.lower() in seen:
            continue
        seen.add(question.lower())
        source = None
        try:
            chunk, filename = excerpts[int(item.get("source")) - 1]
            source = StudySource(document_id=chunk.document_id, filename=filename, page_number=chunk.page_number)
        except (TypeError, ValueError, IndexError):
            pass
        questions.append(QuizQuestion(
            question=question, options=options, answer=answer,
            explanation=_strip_refs(str(item.get("explanation") or "")), source=source,
        ))
    if not questions:
        raise StudyError("Modelul nu a returnat un test valid. Încearcă din nou.")
    return questions[:num_questions]


PROOFREAD_SYSTEM_PROMPT = """You are a meticulous proofreader. You receive a reference text and a JSON
test written from it. The reference text is the authority for how every word is spelled and inflected:
for each noun, name or verb in the test, find how that word is written in the reference text and use
the correct grammatical form of the SAME word (Romanian example: the text has "iezi", "iezii", "iezilor",
"iedul", so write "iezilor", never "iedilor", "iedurilor" or "ieduri"). Fix grammar and agreement
("Câți iezi", not "Câte iezi"), spelling and diacritics, including "?" standing for a missing letter.
Change nothing else: not the meaning, the facts, the language, the number or the order of the options.
Reply with the same JSON object, same keys and same order, and nothing else."""
PROOFREAD_REFERENCE_CHARS = 6000
PROOFREAD_RETRY_SECONDS = 8


def reference_text(excerpts: list[tuple[DocumentChunk, str]], questions: list[QuizQuestion]) -> str:
    """Textul fragmentelor din care vin întrebările: după el se corectează formele cuvintelor."""
    used = {(q.source.document_id, q.source.page_number) for q in questions if q.source}
    chunks = [c for c, _ in excerpts if (c.document_id, c.page_number) in used] or [c for c, _ in excerpts]
    return "\n\n".join(c.text_content[:TEST_EXCERPT_CHARS] for c in chunks)


def _same_order(before: list[str], after: list[str]) -> bool:
    """Fiecare variantă corectată seamănă cel mai mult cu varianta de pe aceeași poziție (nu au fost mutate)."""
    def sim(a: str, b: str) -> float:
        return difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
    return all(
        max(range(len(before)), key=lambda j: sim(before[j], new)) == i for i, new in enumerate(after)
    )


async def proofread(questions: list[QuizQuestion], reference: str = "") -> list[QuizQuestion]:
    """A doua trecere doar pentru limbă. Varianta corectă rămâne pe același index, așa că o
    întrebare corectată e păstrată doar dacă are tot 4 variante distincte; altfel rămâne originalul."""
    payload = {"questions": [{"question": q.question, "options": q.options, "explanation": q.explanation}
                             for q in questions]}
    messages = [{"role": "user", "content": f"<reference>\n{reference[:PROOFREAD_REFERENCE_CHARS]}\n</reference>\n\n"
                                            + json.dumps(payload, ensure_ascii=False)}]
    fixed, text = None, ""
    for attempt in range(2):
        try:
            text = await rag.complete(messages, PROOFREAD_SYSTEM_PROMPT, json_mode=True)
            fixed = _extract_json(text).get("questions")
            break
        except Exception as exc:  # corectura e opțională: orice problemă lasă testul neschimbat
            logger.warning("Corectura testului a eșuat: %s (%s)", exc, text[:120])
            # Limita de tokeni pe minut (nivelul gratuit) se eliberează în câteva secunde.
            if attempt or "limita" not in text:
                return questions
            await asyncio.sleep(PROOFREAD_RETRY_SECONDS)
    if not isinstance(fixed, list) or len(fixed) != len(questions):
        return questions
    out = []
    for original, item in zip(questions, fixed):
        try:
            question = str(item["question"]).strip()
            options = [str(o).strip() for o in item["options"]]
            explanation = _strip_refs(str(item.get("explanation") or ""))
        except (KeyError, TypeError):
            out.append(original)
            continue
        if (not question or len(options) != 4 or not all(options)
                or len({o.lower() for o in options}) != 4 or not _same_order(original.options, options)):
            out.append(original)
            continue
        out.append(original.model_copy(update={"question": question, "options": options,
                                               "explanation": explanation or original.explanation}))
    return out


async def generate_test(
    db: AsyncSession, owner_id: str, document_ids: list[str] | None, difficulty: str, num_questions: int
) -> list[QuizQuestion]:
    if not rag.llm_configured():
        raise StudyError(rag.NOT_CONFIGURED_MSG.split(". ")[0] + ".")
    excerpts = await pick_excerpts(db, owner_id, document_ids, limit=min(16, max(MAX_EXCERPTS, num_questions)))
    if not excerpts:
        raise StudyError("Nu există documente procesate din care să fac un test.")
    system = TEST_SYSTEM_PROMPT.format(
        rules=DIFFICULTY_RULES.get(difficulty, DIFFICULTY_RULES["mediu"]), language=LANGUAGE_RULES
    )
    messages = build_test_prompt(excerpts, num_questions)
    for attempt in range(2):
        text = await rag.complete(messages, system, json_mode=True)
        try:
            questions = parse_test(text, excerpts, num_questions)
            return await proofread(questions, reference_text(excerpts, questions))
        except StudyError as exc:
            # Un JSON stricat apare ocazional; o a doua cerere de obicei reușește.
            # Erorile furnizorului (text între paranteze drepte) nu se reîncearcă.
            if attempt or text.strip().startswith("["):
                raise
            logger.warning("Test invalid de la model, reîncerc: %s", exc)
    raise StudyError("Modelul nu a returnat un test valid. Încearcă din nou.")


def grade(questions: list[dict], answers: list[int | None]) -> tuple[list[int | None], int, list[int]]:
    """Răspunsurile aliniate la întrebări, numărul de răspunsuri corecte și indicii greșiți."""
    answers = (list(answers) + [None] * len(questions))[: len(questions)]
    wrong = [i for i, q in enumerate(questions) if answers[i] != q["answer"]]
    return answers, len(questions) - len(wrong), wrong


def score_of(correct: int, total: int) -> int:
    """Punctajul din 100: 4 corecte din 5 = 80."""
    return round(correct * 100 / total) if total else 0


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
