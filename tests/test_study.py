# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import json
from types import SimpleNamespace

import pytest

from app.study import StudyError, parse_study, spread_indices


def _excerpts():
    chunk = SimpleNamespace(document_id="d1", page_number=3, chunk_index=4, text_content="text")
    return [(chunk, "curs.pdf")]


def test_spread_indices_covers_whole_document():
    assert spread_indices(100, 4) == [12, 37, 62, 87]
    assert spread_indices(3, 10) == [0, 1, 2]
    assert spread_indices(0, 5) == []


def test_parse_study_maps_sources_and_drops_invalid_items():
    raw = "Sigur! " + json.dumps({
        "flashcards": [
            {"question": "Ce e mitoza?", "answer": "Diviziune în 2 celule.", "source": 1},
            {"question": "", "answer": "fără întrebare"},
        ],
        "quiz": [
            {"question": "Câte celule?", "options": ["2", "4", "8", "1"], "answer": 1,
             "explanation": "Meioza dă 4 celule.", "source": "1"},
            {"question": "Răspuns invalid", "options": ["a", "b"], "answer": 5},
            {"question": "Sursă greșită", "options": ["a", "b"], "answer": 0, "source": 9},
        ],
    })
    cards, quiz = parse_study(raw, _excerpts())
    assert [c.question for c in cards] == ["Ce e mitoza?"]
    assert cards[0].source.filename == "curs.pdf" and cards[0].source.page_number == 3
    assert [q.question for q in quiz] == ["Câte celule?", "Sursă greșită"]
    assert quiz[0].answer == 1 and quiz[1].source is None


def test_parse_study_reports_provider_errors():
    with pytest.raises(StudyError, match="limita de cereri"):
        parse_study("[Eroare: limita de cereri a fost atinsă.]", _excerpts())
    with pytest.raises(StudyError, match="quiz valid"):
        parse_study("nu e json", _excerpts())


def test_flashcard_choices_are_shuffled_and_keep_the_right_answer():
    from app.study import shuffled_choices

    for _ in range(20):
        options, correct = shuffled_choices(["4", "2", "8", "1"], 0)
        assert sorted(options) == ["1", "2", "4", "8"] and options[correct] == "4"
    # Fără exact 4 variante distincte și un index valid, cardul rămâne clasic.
    assert shuffled_choices(["a", "b"], 0) == ([], None)
    assert shuffled_choices(["a", "b", "c", "d"], 7) == ([], None)
    assert shuffled_choices(["a", "a", "c", "d"], 0) == ([], None)
    assert shuffled_choices(None, None) == ([], None)


def test_parse_study_keeps_flashcard_options():
    raw = json.dumps({"flashcards": [{"question": "Câte celule?", "answer": "Patru.",
                                      "options": ["4", "2", "8", "1"], "correct": 0, "source": 1}]})
    cards, _ = parse_study(raw, _excerpts())
    assert cards[0].options[cards[0].correct] == "4"


def test_parse_test_keeps_valid_unique_questions_and_trims():
    from app.study import parse_test

    good = {"question": "Capitala?", "options": ["Iași", "Cluj", "București", "Suceava"], "answer": 2,
            "explanation": "Este capitala.", "source": 1}
    raw = json.dumps({"questions": [
        good,
        dict(good),  # duplicat
        {"question": "Doar 3 variante", "options": ["a", "b", "c"], "answer": 0},
        {"question": "Răspuns invalid", "options": ["a", "b", "c", "d"], "answer": 7},
        {"question": "A doua", "options": ["1", "2", "3", "4"], "answer": 0, "source": 9},
        {"question": "A treia", "options": ["x", "y", "z", "w"], "answer": 1},
    ]})
    questions = parse_test(raw, _excerpts(), 2)
    assert [q.question for q in questions] == ["Capitala?", "A doua"]
    first = questions[0]
    assert first.options[first.answer] == "București" and len(first.options) == 4
    assert first.source.filename == "curs.pdf" and questions[1].source is None


def test_parse_test_without_valid_questions_fails():
    from app.study import parse_test

    with pytest.raises(StudyError):
        parse_test('{"questions": []}', _excerpts(), 5)


def test_grade_and_score_out_of_100():
    from app.study import grade, score_of

    questions = [{"answer": a} for a in (0, 1, 2, 3, 0)]
    answers, correct, wrong = grade(questions, [0, 1, 2, 0])  # ultima sărită
    assert answers == [0, 1, 2, 0, None]
    assert correct == 3 and wrong == [3, 4]
    assert score_of(4, 5) == 80 and score_of(3, 5) == 60 and score_of(0, 0) == 0
    assert score_of(2, 3) == 67


def test_generate_test_retries_once_after_invalid_json(monkeypatch):
    import asyncio

    from app import study

    replies = iter(["nu e JSON", json.dumps({"questions": [
        {"question": "Q?", "options": ["a", "b", "c", "d"], "answer": 1, "source": 1}]}), "corectura nu e JSON"])
    calls = []

    async def fake_complete(messages, system, json_mode=False):
        calls.append(system)
        return next(replies)

    async def fake_excerpts(db, owner_id, document_ids, limit=10):
        return _excerpts()

    monkeypatch.setattr(study.rag, "llm_configured", lambda: True)
    monkeypatch.setattr(study.rag, "complete", fake_complete)
    monkeypatch.setattr(study, "pick_excerpts", fake_excerpts)
    questions = asyncio.run(study.generate_test(None, "u1", None, "usor", 5))
    assert len(calls) == 3 and "EASY" in calls[0] and "proofreader" in calls[2]
    assert questions[0].options[questions[0].answer] == "b"


def test_explanations_drop_excerpt_references():
    from app.study import _strip_refs

    assert _strip_refs("Exerptul [1] specifică clar că contractul ține 12 luni.") == "Contractul ține 12 luni."
    assert _strip_refs("Preavizul este de 30 de zile [2][3].") == "Preavizul este de 30 de zile."


def test_proofread_fixes_language_but_never_moves_options(monkeypatch):
    import asyncio

    from app import study
    from app.schemas import QuizQuestion

    original = [
        QuizQuestion(question="Câte iezi avea capra?", options=["cinci", "trei", "patru", "doi"], answer=1),
        QuizQuestion(question="Unde s-a ascuns iedul?", options=["în horn", "în casă", "în groapă", "în pădure"], answer=0),
    ]

    async def fake_complete(messages, system, json_mode=False):
        return json.dumps({"questions": [
            {"question": "Câți iezi avea capra?", "options": ["cinci", "trei", "patru", "doi"], "explanation": "Avea trei iezi [1]."},
            # opțiunile mutate: corectura e refuzată, rămâne originalul
            {"question": "Unde s-a ascuns iedul cel mic?", "options": ["în pădure", "în casă", "în groapă", "în horn"], "explanation": ""},
        ]}, ensure_ascii=False)

    monkeypatch.setattr(study.rag, "complete", fake_complete)
    fixed = asyncio.run(study.proofread(original))
    assert fixed[0].question == "Câți iezi avea capra?" and fixed[0].answer == 1
    assert fixed[0].explanation == "Avea trei iezi."
    assert fixed[1] == original[1]
