# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import pymupdf
import pytest

from app.chunking import chunk_pages, extract_pages, split_text


def test_split_short_text_single_chunk():
    assert split_text("  hello   world  ", 100, 10) == ["hello world"]


def test_split_empty_text():
    assert split_text("   \n ", 100, 10) == []


def test_split_respects_size_and_overlap():
    words = [f"w{i}" for i in range(500)]
    text = " ".join(words)
    chunks = split_text(text, chunk_size=200, overlap=50)
    assert len(chunks) > 1
    assert all(len(c) <= 200 for c in chunks)
    # nu rupem cuvintele
    for c in chunks:
        assert all(tok in words for tok in c.split())
    # suprapunere: începutul fiecărui fragment apare la finalul celui precedent
    for prev, nxt in zip(chunks, chunks[1:]):
        assert nxt.split()[0] in prev.split()
    # acoperire completă
    covered = set(tok for c in chunks for tok in c.split())
    assert covered == set(words)


def test_split_invalid_params():
    with pytest.raises(ValueError):
        split_text("x", 0, 0)
    with pytest.raises(ValueError):
        split_text("x", 10, 10)


def test_chunk_pages_tracks_page_numbers():
    chunks = chunk_pages(["page one text", "", "page three text"], 100, 10)
    assert [(c.index, c.page_number) for c in chunks] == [(0, 1), (1, 3)]


def test_extract_pages_from_real_pdf(tmp_path):
    path = tmp_path / "t.pdf"
    doc = pymupdf.open()
    for txt in ["Prima pagina", "A doua pagina"]:
        doc.new_page().insert_text((72, 72), txt)
    doc.save(path)
    pages = extract_pages(str(path))
    assert len(pages) == 2
    assert "Prima" in pages[0] and "doua" in pages[1]
