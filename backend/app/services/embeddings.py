"""Text embeddings for semantic search.

Default backend is a deterministic hashing embedder (no downloads, works offline).
Set EMBEDDINGS_BACKEND=sentence-transformers for real semantic vectors.
"""

import hashlib
import logging
import math
import re

from app.config import settings

log = logging.getLogger(__name__)
DIM = 256
_model = None


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9+#.]+", (text or "").lower())


def _hash_embed(text: str) -> list[float]:
    vec = [0.0] * DIM
    for tok in tokenize(text):
        feats = [tok] + [tok[i : i + 3] for i in range(max(len(tok) - 2, 0))]
        for f in feats:
            h = int(hashlib.md5(f.encode()).hexdigest(), 16)
            vec[h % DIM] += 1.0 if (h >> 8) % 2 else -1.0
    return _normalize(vec)


def _normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [round(x / norm, 5) for x in vec]


def embed(text: str) -> list[float]:
    global _model
    if settings.embeddings_backend == "sentence-transformers":
        try:
            if _model is None:
                from sentence_transformers import SentenceTransformer

                _model = SentenceTransformer(settings.embedding_model)
            return [round(float(x), 5) for x in _model.encode(text, normalize_embeddings=True)]
        except Exception as exc:  # missing package, no model download, etc.
            log.warning("sentence-transformers unavailable (%s); using hash embeddings", exc)
    return _hash_embed(text)


def cosine(a: list[float] | None, b: list[float] | None) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b, strict=True))
