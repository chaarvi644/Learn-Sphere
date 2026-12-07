import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.config import settings

_hits: dict[str, deque] = defaultdict(deque)


def reset() -> None:
    _hits.clear()


def rate_limit(name: str, limit: int, window: int = 60):
    def dep(request: Request) -> None:
        if not settings.rate_limit_enabled:
            return
        key = f"{name}:{request.client.host if request.client else 'unknown'}"
        q, t = _hits[key], time.monotonic()
        while q and q[0] < t - window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, "Too many requests, please slow down")
        q.append(t)

    return dep
