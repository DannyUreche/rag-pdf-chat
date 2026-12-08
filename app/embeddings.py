# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Model local de embeddings (încărcat o singură dată per proces)."""
import logging
import os
from functools import lru_cache

from app.config import EMBEDDING_BACKEND, EMBEDDING_LITE_DIR, EMBEDDING_MODEL

logger = logging.getLogger(__name__)


class LiteEncoder:
    """Același model, exportat ONNX și cuantizat int8, rulat doar cu onnxruntime + sentencepiece.
    Fără PyTorch: încape în ~250 MB RAM, potrivit pentru găzduirile gratuite de 512 MB."""

    MAX_TOKENS = 128  # max_seq_length al modelului în sentence-transformers
    BOS, PAD, EOS, UNK = 0, 1, 2, 3  # ID-urile speciale XLM-RoBERTa

    def __init__(self, model_dir: str):
        import onnxruntime as ort
        import sentencepiece as spm

        self.sp = spm.SentencePieceProcessor(model_file=os.path.join(model_dir, "sentencepiece.bpe.model"))
        options = ort.SessionOptions()
        options.intra_op_num_threads = max(1, min(4, os.cpu_count() or 1))
        options.enable_cpu_mem_arena = False
        self.session = ort.InferenceSession(
            os.path.join(model_dir, "model_quantized.onnx"), options, providers=["CPUExecutionProvider"]
        )
        self.input_names = {i.name for i in self.session.get_inputs()}

    def _ids(self, text: str) -> list[int]:
        # Vocabularul fairseq al XLM-R e decalat cu 1 față de sentencepiece; 0 (unk) devine 3.
        pieces = [i + 1 if i else self.UNK for i in self.sp.encode(text)][: self.MAX_TOKENS - 2]
        return [self.BOS, *pieces, self.EOS]

    def encode(self, texts, batch_size=32, normalize_embeddings=True, show_progress_bar=False):
        import numpy as np

        out = []
        for start in range(0, len(texts), batch_size):
            rows = [self._ids(t) for t in texts[start : start + batch_size]]
            width = max(len(r) for r in rows)
            ids = np.full((len(rows), width), self.PAD, dtype=np.int64)
            mask = np.zeros((len(rows), width), dtype=np.int64)
            for i, r in enumerate(rows):
                ids[i, : len(r)] = r
                mask[i, : len(r)] = 1
            feeds = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in self.input_names:
                feeds["token_type_ids"] = np.zeros_like(ids)
            hidden = self.session.run(None, feeds)[0]
            # Mean pooling peste token-urile reale, ca în sentence-transformers.
            weights = mask[..., None].astype(np.float32)
            vectors = (hidden * weights).sum(axis=1) / np.clip(weights.sum(axis=1), 1e-9, None)
            if normalize_embeddings:
                vectors /= np.clip(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12, None)
            out.append(vectors)
        return np.concatenate(out) if out else np.zeros((0, 384), dtype=np.float32)


@lru_cache(maxsize=1)
def get_model():
    if EMBEDDING_BACKEND == "lite":
        return LiteEncoder(EMBEDDING_LITE_DIR)

    from sentence_transformers import SentenceTransformer

    if EMBEDDING_BACKEND == "onnx":
        # ONNX Runtime e de ~2-3x mai rapid pe CPU decât PyTorch, cu vectori practic identici.
        try:
            return SentenceTransformer(EMBEDDING_MODEL, backend="onnx")
        except Exception:  # noqa: BLE001 - lipsește optimum/onnxruntime sau fișierul ONNX
            logger.warning("Backend-ul ONNX nu e disponibil, folosesc PyTorch", exc_info=True)
    return SentenceTransformer(EMBEDDING_MODEL)


def embed_texts(texts: list[str], batch_size: int = 32) -> list[list[float]]:
    vectors = get_model().encode(
        texts, batch_size=batch_size, normalize_embeddings=True, show_progress_bar=False
    )
    return vectors.tolist()


@lru_cache(maxsize=512)
def _embed_query_cached(text: str) -> tuple[float, ...]:
    return tuple(embed_texts([text])[0])


def embed_query(text: str) -> list[float]:
    # Întrebările repetate (sugestii, reîncercări) nu mai sunt recalculate.
    return list(_embed_query_cached(text.strip()))
