# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Vizualizarea unei pagini PDF și zonele de evidențiat pentru un fragment citat."""
import re

import pymupdf

_NON_WORD = re.compile(r"[^\w]+", re.UNICODE)


def _norm(word: str) -> str:
    return _NON_WORD.sub("", word.lower())


def render_page_png(path: str, page_number: int, zoom: float = 1.6) -> bytes:
    with pymupdf.open(path) as doc:
        if not 1 <= page_number <= doc.page_count:
            raise IndexError(page_number)
        pix = doc[page_number - 1].get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        return pix.tobytes("png")


def highlight_rects(path: str, page_number: int, text: str | None) -> dict:
    """Dreptunghiurile (relative la pagină, 0..1) ale cuvintelor din `text` găsite pe pagină.

    Comparăm secvențe de câte 3 cuvinte normalizate, ca să nu evidențiem cuvinte comune
    izolate ("și", "de") care apar și în afara fragmentului citat."""
    with pymupdf.open(path) as doc:
        if not 1 <= page_number <= doc.page_count:
            raise IndexError(page_number)
        page = doc[page_number - 1]
        width, height = page.rect.width, page.rect.height
        result = {"page": page_number, "page_count": doc.page_count, "width": width, "height": height, "rects": []}
        if not text:
            return result

        target = [t for t in (_norm(w) for w in text.split()) if t]
        if not target:
            return result
        n = min(3, len(target))
        grams = {tuple(target[i : i + n]) for i in range(len(target) - n + 1)}

        words = [w for w in page.get_text("words") if _norm(w[4])]
        tokens = [_norm(w[4]) for w in words]
        marked = [False] * len(words)
        for i in range(len(tokens) - n + 1):
            if tuple(tokens[i : i + n]) in grams:
                for k in range(i, i + n):
                    marked[k] = True

        # Unim cuvintele marcate de pe același rând într-un singur dreptunghi.
        lines: dict[tuple, list[float]] = {}
        for w, on in zip(words, marked):
            if not on:
                continue
            key = (w[5], w[6])  # (bloc, rând)
            box = lines.get(key)
            lines[key] = [w[0], w[1], w[2], w[3]] if box is None else [
                min(box[0], w[0]), min(box[1], w[1]), max(box[2], w[2]), max(box[3], w[3])]
        result["rects"] = [
            [round(x0 / width, 5), round(y0 / height, 5), round(x1 / width, 5), round(y1 / height, 5)]
            for x0, y0, x1, y1 in sorted(lines.values(), key=lambda b: (b[1], b[0]))
        ]
        return result
