"""Live provider integrations. Each returns normalised dicts or raises ProviderError."""

import logging
import re

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Resource
from app.services import embeddings
from app.services.dedupe import find_duplicate, url_key
from app.services.search import resource_text

log = logging.getLogger(__name__)


class ProviderError(Exception):
    pass


def parse_iso_duration(value: str) -> int | None:
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value or "")
    if not m:
        return None
    h, mi, s = (int(x or 0) for x in m.groups())
    return h * 60 + mi + (1 if s >= 30 else 0)


def is_configured(slug: str) -> bool:
    if slug == "youtube":
        return bool(settings.youtube_api_key)
    return True


def youtube_search(query: str, limit: int = 8) -> list[dict]:
    if not settings.youtube_api_key:
        raise ProviderError("YouTube is not configured (set YOUTUBE_API_KEY)")
    try:
        with httpx.Client(timeout=10) as c:
            r = c.get(
                "https://www.googleapis.com/youtube/v3/search",
                params={
                    "part": "snippet",
                    "q": query,
                    "type": "video",
                    "maxResults": limit,
                    "key": settings.youtube_api_key,
                    "videoEmbeddable": "true",
                },
            )
            if r.status_code == 403:
                raise ProviderError("YouTube quota exceeded or key rejected")
            r.raise_for_status()
            items = r.json().get("items", [])
            ids = ",".join(i["id"]["videoId"] for i in items)
            durations: dict[str, int | None] = {}
            if ids:
                d = c.get(
                    "https://www.googleapis.com/youtube/v3/videos",
                    params={"part": "contentDetails", "id": ids, "key": settings.youtube_api_key},
                )
                if d.status_code == 200:
                    durations = {
                        v["id"]: parse_iso_duration(v["contentDetails"]["duration"])
                        for v in d.json().get("items", [])
                    }
    except httpx.HTTPError as exc:
        raise ProviderError(f"YouTube request failed: {exc}") from exc
    out = []
    for i in items:
        vid = i["id"]["videoId"]
        sn = i["snippet"]
        out.append(
            {
                "title": sn["title"],
                "description": sn.get("description", ""),
                "url": f"https://www.youtube.com/watch?v={vid}",
                "provider": "youtube",
                "resource_type": "video",
                "difficulty": "beginner",
                "is_free": True,
                "duration_minutes": durations.get(vid),
                "tags": [query.lower()],
                "thumbnail": sn.get("thumbnails", {}).get("medium", {}).get("url", ""),
            }
        )
    return out


def mslearn_search(query: str, limit: int = 8) -> list[dict]:
    try:
        with httpx.Client(timeout=10) as c:
            r = c.get(
                "https://learn.microsoft.com/api/search",
                params={"search": query, "locale": "en-us", "$top": limit, "facet": "category"},
            )
            r.raise_for_status()
            results = r.json().get("results", [])
    except (httpx.HTTPError, ValueError) as exc:
        raise ProviderError(f"Microsoft Learn request failed: {exc}") from exc
    out = []
    for i in results:
        if not i.get("url"):
            continue
        out.append(
            {
                "title": i.get("title", "")[:300],
                "description": i.get("description", ""),
                "url": i["url"],
                "provider": "microsoft-learn",
                "resource_type": "documentation" if i.get("category") == "Documentation" else "tutorial",
                "difficulty": "beginner",
                "is_free": True,
                "duration_minutes": None,
                "tags": [query.lower()],
            }
        )
    return out


LIVE = {"youtube": youtube_search, "microsoft-learn": mslearn_search}


def ingest(db: Session, items: list[dict]) -> list[Resource]:
    """Normalise → de-duplicate → store. Returns the stored Resource rows."""
    stored = []
    for it in items:
        dup = find_duplicate(db, it["url"], it["title"], it["provider"])
        if dup:
            stored.append(dup)
            continue
        r = Resource(**it, url_key=url_key(it["url"]))
        r.embedding = embeddings.embed(resource_text(r.title, r.description, r.tags))
        db.add(r)
        stored.append(r)
    db.commit()
    return stored


def fetch_live(db: Session, query: str, enabled_slugs: set[str]) -> tuple[list[Resource], list[str]]:
    warnings, rows = [], []
    for slug, fn in LIVE.items():
        if slug not in enabled_slugs:
            continue
        try:
            rows += ingest(db, fn(query))
        except ProviderError as exc:
            warnings.append(str(exc))
        except Exception as exc:  # never let a provider break search
            log.exception("provider %s crashed", slug)
            warnings.append(f"{slug} failed unexpectedly: {exc}")
    return rows, warnings
