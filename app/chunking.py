# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Extragerea textului din PDF și împărțirea lui în fragmente (chunks) cu suprapunere."""
from dataclasses import dataclass

import pymupdf


@dataclass
class Chunk:
    index: int
    page_number: int  # 1-indexat
    text: str


def split_text(text: str, chunk_size: int = 1000, overlap: int = 200) -> list[str]:
    """Împarte textul în bucăți de ~chunk_size caractere, cu suprapunere,
    încercând să taie la un spațiu alb pentru a nu rupe cuvintele."""
    if chunk_size <= 0:
        raise ValueError("chunk_size trebuie să fie pozitiv")
    if not 0 <= overlap < chunk_size:
        raise ValueError("overlap trebuie să fie în intervalul [0, chunk_size)")

    text = " ".join(text.split())  # normalizăm spațiile albe
    chunks: list[str] = []
    start, length = 0, len(text)
    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            cut = text.rfind(" ", start + chunk_size // 2, end)
            if cut != -1:
                end = cut
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= length:
            break
        start = max(end - overlap, start + 1)
        # ne aliniem la începutul unui cuvânt
        if start > 0 and text[start - 1] != " ":
            nxt = text.find(" ", start, end)
            if nxt != -1:
                start = nxt + 1
    return chunks


def extract_pages(file_path: str) -> list[str]:
    with pymupdf.open(file_path) as doc:
        return [page.get_text("text") for page in doc]


def chunk_pages(pages: list[str], chunk_size: int = 1000, overlap: int = 200) -> list[Chunk]:
    chunks: list[Chunk] = []
    for page_no, page_text in enumerate(pages, start=1):
        for piece in split_text(page_text, chunk_size, overlap):
            chunks.append(Chunk(index=len(chunks), page_number=page_no, text=piece))
    return chunks
