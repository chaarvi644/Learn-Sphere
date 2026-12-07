from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Bookmark, Category, Progress, Resource, User
from app.schemas import ResourceOut
from app.services import embeddings

SORTS = {"relevance", "newest", "duration_asc", "duration_desc", "title"}


def resource_text(title: str, description: str, tags: list[str]) -> str:
    return f"{title}. {' '.join(tags or [])}. {description}"


def lexical_score(r: Resource, qtokens: list[str]) -> float:
    if not qtokens:
        return 0.0
    title = set(embeddings.tokenize(r.title))
    tags = set(embeddings.tokenize(" ".join(r.tags or [])))
    desc = set(embeddings.tokenize(r.description))
    total = 0.0
    for t in qtokens:
        total += 3 * (t in title) + 2 * (t in tags) + 1 * (t in desc)
    return total / (6 * len(qtokens))


def to_out(r: Resource, user_bookmarks: set[int], progress: dict[int, str], relevance=None) -> ResourceOut:
    out = ResourceOut.model_validate(r)
    out.category_name = r.category.name if r.category else None
    out.relevance = round(relevance, 3) if relevance is not None else None
    out.is_bookmarked = r.id in user_bookmarks
    out.progress_status = progress.get(r.id)
    return out


def user_state(db: Session, user: User | None) -> tuple[set[int], dict[int, str]]:
    if not user:
        return set(), {}
    bms = set(db.scalars(select(Bookmark.resource_id).where(Bookmark.user_id == user.id)))
    prog = {p.resource_id: p.status for p in db.scalars(select(Progress).where(Progress.user_id == user.id))}
    return bms, prog


def search_resources(
    db: Session,
    user: User | None,
    q: str = "",
    providers: list[str] | None = None,
    is_free: bool | None = None,
    difficulty: str | None = None,
    resource_type: str | None = None,
    category: str | None = None,
    min_duration: int | None = None,
    max_duration: int | None = None,
    sort: str = "relevance",
    page: int = 1,
    page_size: int = 12,
    ids: set[int] | None = None,
) -> tuple[list[ResourceOut], int]:
    stmt = select(Resource).where(Resource.is_active.is_(True))
    if providers:
        stmt = stmt.where(Resource.provider.in_(providers))
    if is_free is not None:
        stmt = stmt.where(Resource.is_free.is_(is_free))
    if difficulty:
        stmt = stmt.where(Resource.difficulty == difficulty)
    if resource_type:
        stmt = stmt.where(Resource.resource_type == resource_type)
    if category:
        stmt = stmt.join(Category, Resource.category_id == Category.id).where(Category.slug == category)
    if min_duration is not None:
        stmt = stmt.where(Resource.duration_minutes >= min_duration)
    if max_duration is not None:
        stmt = stmt.where(Resource.duration_minutes <= max_duration)
    if ids is not None:
        stmt = stmt.where(Resource.id.in_(ids))
    candidates = list(db.scalars(stmt))

    qtokens = embeddings.tokenize(q)
    scored: list[tuple[Resource, float]] = []
    if qtokens:
        qvec = embeddings.embed(q)
        for r in candidates:
            lex = lexical_score(r, qtokens)
            sem = max(embeddings.cosine(qvec, r.embedding), 0.0)
            rel = 0.65 * lex + 0.35 * sem
            # keep a result only if it has some lexical hit or a clearly related embedding
            if lex > 0 or sem >= 0.35:
                scored.append((r, rel))
    else:
        scored = [(r, 0.0) for r in candidates]

    if sort == "newest":
        scored.sort(key=lambda x: x[0].created_at, reverse=True)
    elif sort == "duration_asc":
        scored.sort(key=lambda x: (x[0].duration_minutes is None, x[0].duration_minutes or 0))
    elif sort == "duration_desc":
        scored.sort(key=lambda x: -(x[0].duration_minutes or 0))
    elif sort == "title":
        scored.sort(key=lambda x: x[0].title.lower())
    else:
        scored.sort(key=lambda x: (-x[1], x[0].title))

    total = len(scored)
    start = (page - 1) * page_size
    bms, prog = user_state(db, user)
    items = [to_out(r, bms, prog, rel if qtokens else None) for r, rel in scored[start : start + page_size]]
    return items, total
