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
