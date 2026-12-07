from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import get_db, get_optional_user
from app.models import Category, Progress, Provider, Resource, SearchHistory, User, now
from app.schemas import CategoryOut, ProviderOut, ResourceOut, SearchOut
from app.services import providers as prov
from app.services.search import SORTS, search_resources, to_out, user_state

router = APIRouter(tags=["resources"])


@router.get("/resources", response_model=SearchOut)
def search(
    q: str = Query("", max_length=200),
    provider: list[str] = Query(default=[]),
    is_free: bool | None = None,
    difficulty: str | None = Query(None, pattern="^(beginner|intermediate|advanced)$"),
    resource_type: str | None = None,
    category: str | None = None,
    min_duration: int | None = Query(None, ge=0),
    max_duration: int | None = Query(None, ge=0),
    sort: str = "relevance",
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=50),
    live: bool = False,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
):
    if sort not in SORTS:
        raise HTTPException(422, f"sort must be one of {sorted(SORTS)}")
    warnings: list[str] = []
    if live and q.strip():
        enabled = {p.slug for p in db.scalars(select(Provider).where(Provider.enabled.is_(True)))}
        _, warnings = prov.fetch_live(db, q, enabled)
    disabled = {p.slug for p in db.scalars(select(Provider).where(Provider.enabled.is_(False)))}
    wanted = [p for p in provider if p not in disabled] if provider else None
    if provider and not wanted:
        return SearchOut(items=[], total=0, page=page, page_size=page_size, warnings=warnings)
    if wanted is None and disabled:
        wanted = [p.slug for p in db.scalars(select(Provider).where(Provider.enabled.is_(True)))]
    items, total = search_resources(
        db,
        user,
        q,
        wanted,
        is_free,
        difficulty,
        resource_type,
        category,
        min_duration,
        max_duration,
        sort,
        page,
        page_size,
    )
    if q.strip() and user and page == 1:
        db.add(SearchHistory(user_id=user.id, query=q.strip()[:300], result_count=total))
        db.commit()
    return SearchOut(items=items, total=total, page=page, page_size=page_size, warnings=warnings)


@router.get("/resources/meta")
def meta(db: Session = Depends(get_db)):
    provs = db.scalars(select(Provider).where(Provider.enabled.is_(True)).order_by(Provider.name))
    return {
        "providers": [{"slug": p.slug, "name": p.name} for p in provs],
        "categories": [
            CategoryOut.model_validate(c).model_dump()
            for c in db.scalars(select(Category).order_by(Category.name))
        ],
        "types": ["course", "video", "tutorial", "documentation", "certification", "project", "article"],
        "difficulties": ["beginner", "intermediate", "advanced"],
    }


@router.get("/providers", response_model=list[ProviderOut])
def list_providers(db: Session = Depends(get_db)):
    out = []
    for p in db.scalars(select(Provider).order_by(Provider.name)):
        o = ProviderOut.model_validate(p)
        o.configured = prov.is_configured(p.slug)
        out.append(o)
    return out


@router.get("/resources/{resource_id}", response_model=ResourceOut)
def get_resource(
    resource_id: int, db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)
):
    r = db.get(Resource, resource_id)
    if not r or not r.is_active:
        raise HTTPException(404, "Resource not found")
    bms, prog = user_state(db, user)
    return to_out(r, bms, prog)


@router.post("/resources/{resource_id}/open", status_code=204)
def track_open(
    resource_id: int, db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)
):
    """Called when a user opens a resource link; creates 'started' progress if none."""
    if user and db.get(Resource, resource_id):
        if not db.scalar(
            select(Progress).where(Progress.user_id == user.id, Progress.resource_id == resource_id)
        ):
            db.add(Progress(user_id=user.id, resource_id=resource_id, status="started", started_at=now()))
            db.commit()
