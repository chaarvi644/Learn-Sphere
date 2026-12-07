from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import Activity, Roadmap, User
from app.ratelimit import rate_limit
from app.schemas import ChatIn, RoadmapIn, SkillGapIn, StageToggle
from app.services import ai, ollama

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status")
def ai_status():
    return ollama.status()


@router.get("/recommendations")
def recommendations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ai.recommend(db, user)


@router.post("/chat", dependencies=[Depends(rate_limit("chat", 30))])
def chat(body: ChatIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Server-sent events: token* → sources → done (or error → sources → done)."""
    messages = [m.model_dump() for m in body.messages]
    payload, sources = ai.prepare_chat(db, user, messages)
    return StreamingResponse(
        ai.chat_events(payload, sources),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/skill-gap")
def skill_gap(body: SkillGapIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        result = ai.skill_gap(db, user, body.role, body.skills)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from None
    db.add(Activity(user_id=user.id, kind="skill_gap", detail=result["role"]))
    db.commit()
    return result


@router.get("/roles")
def roles():
    return sorted(ai.ROLE_SKILLS)


# ---------- roadmaps ----------
def _roadmap_out(db: Session, user: User, rm: Roadmap) -> dict:
    data = ai.expand_roadmap(db, user, rm.data)
    n = len(data["stages"])
    done = [i for i in rm.completed_stages if 0 <= i < n]
    return {
        "id": rm.id,
        "title": rm.title,
        "goal": rm.goal,
        "generated_by": rm.generated_by,
        "created_at": rm.created_at,
        "completed_stages": done,
        "progress_percent": round(100 * len(done) / n) if n else 0,
        **{k: v for k, v in data.items() if k != "title"},
    }


@router.post("/roadmaps", status_code=201, dependencies=[Depends(rate_limit("roadmap", 10))])
def create_roadmap(body: RoadmapIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data, by = ai.build_roadmap(db, user, body.goal.strip(), body.level, body.hours_per_week)
    rm = Roadmap(user_id=user.id, title=data["title"], goal=body.goal.strip(), data=data, generated_by=by)
    db.add(rm)
    db.add(Activity(user_id=user.id, kind="roadmap", detail=rm.title))
    db.commit()
    return _roadmap_out(db, user, rm)


@router.get("/roadmaps")
def list_roadmaps(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Roadmap).where(Roadmap.user_id == user.id).order_by(Roadmap.created_at.desc()))
    return [_roadmap_out(db, user, r) for r in rows]


def _own_roadmap(db: Session, user: User, rid: int) -> Roadmap:
    rm = db.get(Roadmap, rid)
    if not rm or rm.user_id != user.id:
        raise HTTPException(404, "Roadmap not found")
    return rm


@router.get("/roadmaps/{rid}")
def get_roadmap(rid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _roadmap_out(db, user, _own_roadmap(db, user, rid))


@router.patch("/roadmaps/{rid}/stages/{idx}")
def toggle_stage(
    rid: int,
    idx: int,
    body: StageToggle,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rm = _own_roadmap(db, user, rid)
    if not 0 <= idx < len(rm.data["stages"]):
        raise HTTPException(404, "Stage not found")
    done = set(rm.completed_stages)
    done.add(idx) if body.completed else done.discard(idx)
    rm.completed_stages = sorted(done)
    db.commit()
    return _roadmap_out(db, user, rm)


@router.delete("/roadmaps/{rid}", status_code=204)
def delete_roadmap(rid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_own_roadmap(db, user, rid))
    db.commit()
