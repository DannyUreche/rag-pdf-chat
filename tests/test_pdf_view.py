# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import pymupdf

from app.pdf_view import highlight_rects, render_page_png


def _pdf(tmp_path):
    path = str(tmp_path / "doc.pdf")
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 100), "Titlul documentului de test")
    page.insert_text((72, 200), "Preavizul este de 30 de zile, comunicat in scris.")
    page.insert_text((72, 300), "Alt paragraf care nu are legatura cu fragmentul.")
    doc.save(path)
    return path


def test_highlights_only_the_cited_passage(tmp_path):
    out = highlight_rects(_pdf(tmp_path), 1, "Preavizul este de 30 de zile, comunicat in scris.")
    assert out["page_count"] == 1 and len(out["rects"]) == 1
    x0, y0, x1, y1 = out["rects"][0]
    assert 0 <= x0 < x1 <= 1 and 0.2 < y0 < y1 < 0.26  # rândul de la y≈200 din 842


def test_no_text_or_no_match_gives_no_highlights(tmp_path):
    path = _pdf(tmp_path)
    assert highlight_rects(path, 1, None)["rects"] == []
    assert highlight_rects(path, 1, "cu totul altceva aici")["rects"] == []


def test_render_page_png(tmp_path):
    assert render_page_png(_pdf(tmp_path), 1, 1.0).startswith(b"\x89PNG")
