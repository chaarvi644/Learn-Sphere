from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import (
    Activity,
    Bookmark,
    Collection,
    CollectionItem,
    Note,
    Progress,
    Resource,
    User,
    now,
)
from app.schemas import (
    BookmarkIn,
    CollectionIn,
    CollectionOut,
    NoteIn,
    NoteOut,
    ProfileUpdate,
    ProgressIn,
    ProgressOut,
    ResourceOut,
    UserOut,
)
from app.services.search import to_out, user_state

router = APIRouter(tags=["library"])


def _resource_or_404(db: Session, rid: int) -> Resource:
    r = db.get(Resource, rid)
    if not r:
        raise HTTPException(404, "Resource not found")
    return r


def _log(db: Session, user: User, kind: str, detail: str = "", minutes: int = 0) -> None:
    db.add(Activity(user_id=user.id, kind=kind, detail=detail[:300], minutes=minutes))


# ---------- profile ----------
@router.get("/users/me", response_model=UserOut)
def profile(user: User = Depends(get_current_user)):
    return user


@router.patch("/users/me", response_model=UserOut)
def update_profile(
    body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(user, k, v)
    db.add(user)
    db.commit()
    return user


# ---------- bookmarks ----------
@router.get("/bookmarks", response_model=list[ResourceOut])
def list_bookmarks(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Resource)
        .join(Bookmark, Bookmark.resource_id == Resource.id)
        .where(Bookmark.user_id == user.id)
        .order_by(Bookmark.created_at.desc())
    ).all()
    bms, prog = user_state(db, user)
    return [to_out(r, bms, prog) for r in rows]


@router.post("/bookmarks", status_code=201)
def add_bookmark(body: BookmarkIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = _resource_or_404(db, body.resource_id)
    if not db.scalar(select(Bookmark).where(Bookmark.user_id == user.id, Bookmark.resource_id == r.id)):
        db.add(Bookmark(user_id=user.id, resource_id=r.id))
        _log(db, user, "bookmark", r.title)
        db.commit()
    return {"ok": True}


@router.delete("/bookmarks/{resource_id}", status_code=204)
def remove_bookmark(resource_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    b = db.scalar(select(Bookmark).where(Bookmark.user_id == user.id, Bookmark.resource_id == resource_id))
    if b:
        db.delete(b)
        db.commit()


# ---------- collections ----------
def _collection_out(db: Session, user: User, c: Collection) -> CollectionOut:
    ids = [i.resource_id for i in c.items]
    rows = {r.id: r for r in db.scalars(select(Resource).where(Resource.id.in_(ids)))} if ids else {}
    bms, prog = user_state(db, user)
    return CollectionOut(
        id=c.id,
        name=c.name,
        description=c.description,
        resources=[to_out(rows[i], bms, prog) for i in ids if i in rows],
    )


def _own_collection(db: Session, user: User, cid: int) -> Collection:
    c = db.get(Collection, cid)
    if not c or c.user_id != user.id:
        raise HTTPException(404, "Collection not found")
    return c


@router.get("/collections", response_model=list[CollectionOut])
def list_collections(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cols = db.scalars(select(Collection).where(Collection.user_id == user.id).order_by(Collection.created_at))
    return [_collection_out(db, user, c) for c in cols]


@router.post("/collections", response_model=CollectionOut, status_code=201)
def create_collection(
    body: CollectionIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    c = Collection(user_id=user.id, name=body.name.strip(), description=body.description)
    db.add(c)
    db.commit()
    return _collection_out(db, user, c)


@router.delete("/collections/{cid}", status_code=204)
def delete_collection(cid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_own_collection(db, user, cid))
    db.commit()


@router.post("/collections/{cid}/items", response_model=CollectionOut)
def add_to_collection(
    cid: int, body: BookmarkIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    c = _own_collection(db, user, cid)
    _resource_or_404(db, body.resource_id)
    if not any(i.resource_id == body.resource_id for i in c.items):
        c.items.append(CollectionItem(resource_id=body.resource_id))
        db.commit()
    return _collection_out(db, user, c)


@router.delete("/collections/{cid}/items/{resource_id}", response_model=CollectionOut)
def remove_from_collection(
    cid: int, resource_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    c = _own_collection(db, user, cid)
    for i in list(c.items):
        if i.resource_id == resource_id:
            c.items.remove(i)
    db.commit()
    return _collection_out(db, user, c)


# ---------- notes ----------
@router.get("/notes", response_model=list[NoteOut])
def list_notes(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Note, Resource.title)
        .join(Resource, Resource.id == Note.resource_id)
        .where(Note.user_id == user.id)
        .order_by(Note.updated_at.desc())
    ).all()
    return [
        NoteOut(resource_id=n.resource_id, content=n.content, updated_at=n.updated_at, resource_title=t)
        for n, t in rows
    ]


@router.get("/notes/{resource_id}", response_model=NoteOut | None)
def get_note(resource_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalar(select(Note).where(Note.user_id == user.id, Note.resource_id == resource_id))


@router.put("/notes/{resource_id}", response_model=NoteOut)
def save_note(
    resource_id: int, body: NoteIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    _resource_or_404(db, resource_id)
    n = db.scalar(select(Note).where(Note.user_id == user.id, Note.resource_id == resource_id))
    if n:
        n.content = body.content
    else:
        n = Note(user_id=user.id, resource_id=resource_id, content=body.content)
        db.add(n)
    db.commit()
    db.refresh(n)
    return n


@router.delete("/notes/{resource_id}", status_code=204)
def delete_note(resource_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.scalar(select(Note).where(Note.user_id == user.id, Note.resource_id == resource_id))
    if n:
        db.delete(n)
        db.commit()


# ---------- progress ----------
@router.get("/progress", response_model=list[ProgressOut])
def list_progress(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Progress, Resource)
        .join(Resource, Resource.id == Progress.resource_id)
        .where(Progress.user_id == user.id)
        .order_by(Progress.updated_at.desc())
    ).all()
    bms, prog = user_state(db, user)
    return [
        ProgressOut(
            resource=to_out(r, bms, prog),
            status=p.status,
            minutes_spent=p.minutes_spent,
            updated_at=p.updated_at,
            completed_at=p.completed_at,
        )
        for p, r in rows
    ]


@router.put("/progress/{resource_id}", response_model=ProgressOut)
def set_progress(
    resource_id: int, body: ProgressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    r = _resource_or_404(db, resource_id)
    p = db.scalar(select(Progress).where(Progress.user_id == user.id, Progress.resource_id == resource_id))
    if not p:
        p = Progress(user_id=user.id, resource_id=resource_id, minutes_spent=0, started_at=now())
        db.add(p)
    p.status = body.status
    p.minutes_spent = (p.minutes_spent or 0) + body.add_minutes
    p.completed_at = now() if body.status == "completed" else None
    _log(db, user, f"progress:{body.status}", r.title, body.add_minutes)
    db.commit()
    db.refresh(p)
    bms, prog = user_state(db, user)
    return ProgressOut(
        resource=to_out(r, bms, prog),
        status=p.status,
        minutes_spent=p.minutes_spent,
        updated_at=p.updated_at,
        completed_at=p.completed_at,
    )
