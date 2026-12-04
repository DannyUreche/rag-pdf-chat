"""Model local de embeddings (încărcat o singură dată per proces)."""
import logging
from functools import lru_cache

from app.config import EMBEDDING_BACKEND, EMBEDDING_MODEL

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def get_model():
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
