import re
from urllib.parse import parse_qs, urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Resource

_TRACKING = re.compile(r"^(utm_|fbclid|gclid|ref$|si$)")


def url_key(url: str) -> str:
    """Canonical form of a URL used to detect duplicates."""
    p = urlparse(url.strip())
    host = p.netloc.lower().removeprefix("www.")
    path = p.path.rstrip("/")
    if host in ("youtu.be",):
        return f"youtube.com/watch?v={path.lstrip('/')}"
    q = parse_qs(p.query)
    if host.endswith("youtube.com") and "v" in q:
        return f"youtube.com/watch?v={q['v'][0]}"
    keep = sorted((k, v[0]) for k, v in q.items() if not _TRACKING.match(k))
    qs = "&".join(f"{k}={v}" for k, v in keep)
    return f"{host}{path}" + (f"?{qs}" if qs else "")


def norm_title(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()


def find_duplicate(db: Session, url: str, title: str, provider: str) -> Resource | None:
    existing = db.scalar(select(Resource).where(Resource.url_key == url_key(url)))
    if existing:
        return existing
    nt = norm_title(title)
    for r in db.scalars(select(Resource).where(Resource.provider == provider)):
        if norm_title(r.title) == nt:
            return r
    return None
