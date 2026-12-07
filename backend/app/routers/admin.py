from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import get_db, require_admin
from app.models import Category, Provider, Resource, User
from app.schemas import (
    CategoryIn,
    CategoryOut,
    ProviderOut,
    ProviderUpdate,
    ResourceCreate,
    ResourceOut,
    ResourceUpdate,
    UserOut,
)
from app.services import embeddings
from app.services import providers as prov
from app.services.dedupe import find_duplicate, url_key
from app.services.search import resource_text, to_out
from app.services.seed import slugify

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    def count(model, *where):
        return db.scalar(select(func.count()).select_from(model).where(*where))

    return {
        "users": count(User),
        "resources": count(Resource),
        "categories": count(Category),
        "providers": count(Provider),
        "admins": count(User, User.role == "admin"),
    }


# ---- users ----
@router.get("/users", response_model=list[UserOut])
def users(q: str = "", db: Session = Depends(get_db)):
    stmt = select(User).order_by(User.created_at.desc())
    if q:
        stmt = stmt.where(User.email.ilike(f"%{q}%") | User.name.ilike(f"%{q}%"))
    return db.scalars(stmt.limit(200)).all()


@router.patch("/users/{uid}", response_model=UserOut)
def update_user(
    uid: int,
    role: str | None = Query(None, pattern="^(user|admin)$"),
    is_active: bool | None = None,
    me: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found")
    if u.id == me.id and (role == "user" or is_active is False):
        raise HTTPException(400, "You cannot demote or disable your own account")
    if role:
        u.role = role
    if is_active is not None:
        u.is_active = is_active
        u.token_version += 1
    db.commit()
    return u


# ---- resources ----
@router.get("/resources", response_model=list[ResourceOut])
def list_resources(q: str = "", db: Session = Depends(get_db)):
    stmt = select(Resource).order_by(Resource.created_at.desc())
    if q:
        stmt = stmt.where(Resource.title.ilike(f"%{q}%"))
    return [to_out(r, set(), {}) for r in db.scalars(stmt.limit(200))]


@router.post("/resources", response_model=ResourceOut, status_code=201)
def create_resource(body: ResourceCreate, db: Session = Depends(get_db)):
    if find_duplicate(db, body.url, body.title, body.provider):
        raise HTTPException(409, "A resource with this URL or title already exists")
    r = Resource(**body.model_dump(), url_key=url_key(body.url))
    r.embedding = embeddings.embed(resource_text(r.title, r.description, r.tags))
    db.add(r)
    db.commit()
    return to_out(r, set(), {})


@router.put("/resources/{rid}", response_model=ResourceOut)
def update_resource(rid: int, body: ResourceUpdate, db: Session = Depends(get_db)):
    r = db.get(Resource, rid)
    if not r:
        raise HTTPException(404, "Resource not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(r, k, v)
    r.embedding = embeddings.embed(resource_text(r.title, r.description, r.tags))
    db.commit()
    return to_out(r, set(), {})


@router.delete("/resources/{rid}", status_code=204)
def delete_resource(rid: int, db: Session = Depends(get_db)):
    r = db.get(Resource, rid)
    if not r:
        raise HTTPException(404, "Resource not found")
    db.delete(r)
    db.commit()


# ---- categories ----
@router.get("/categories", response_model=list[CategoryOut])
def categories(db: Session = Depends(get_db)):
    return db.scalars(select(Category).order_by(Category.name)).all()


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(body: CategoryIn, db: Session = Depends(get_db)):
    if db.scalar(select(Category).where(Category.slug == slugify(body.name))):
        raise HTTPException(409, "Category already exists")
    c = Category(name=body.name.strip(), slug=slugify(body.name))
    db.add(c)
    db.commit()
    return c


@router.delete("/categories/{cid}", status_code=204)
def delete_category(cid: int, db: Session = Depends(get_db)):
    c = db.get(Category, cid)
    if not c:
        raise HTTPException(404, "Category not found")
    for r in db.scalars(select(Resource).where(Resource.category_id == cid)):
        r.category_id = None
    db.delete(c)
    db.commit()


# ---- providers ----
@router.get("/providers", response_model=list[ProviderOut])
def providers(db: Session = Depends(get_db)):
    out = []
    for p in db.scalars(select(Provider).order_by(Provider.name)):
        o = ProviderOut.model_validate(p)
        o.configured = prov.is_configured(p.slug)
        out.append(o)
    return out


@router.patch("/providers/{slug}", response_model=ProviderOut)
def update_provider(slug: str, body: ProviderUpdate, db: Session = Depends(get_db)):
    p = db.scalar(select(Provider).where(Provider.slug == slug))
    if not p:
        raise HTTPException(404, "Provider not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    db.commit()
    o = ProviderOut.model_validate(p)
    o.configured = prov.is_configured(p.slug)
    return o
