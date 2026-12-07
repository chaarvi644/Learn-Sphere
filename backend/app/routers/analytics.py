from collections import Counter
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.models import Activity, Bookmark, Progress, Resource, Roadmap, SearchHistory, User, now
from app.services.search import to_out, user_state

router = APIRouter(tags=["analytics"])


def _days(n: int) -> list[str]:
    today = now().date()
    return [(today - timedelta(days=i)).isoformat() for i in range(n - 1, -1, -1)]


@router.get("/analytics")
def analytics(days: int = 30, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    days = min(max(days, 7), 90)
    since = now() - timedelta(days=days)
    labels = _days(days)
    acts = db.scalars(select(Activity).where(Activity.user_id == user.id, Activity.created_at >= since)).all()
    minutes, events = Counter(), Counter()
    for a in acts:
        d = a.created_at.date().isoformat()
        minutes[d] += a.minutes
        events[d] += 1
    searches = db.scalars(
        select(SearchHistory)
        .where(SearchHistory.user_id == user.id)
        .order_by(SearchHistory.created_at.desc())
    ).all()
    per_day_search = Counter(s.created_at.date().isoformat() for s in searches if s.created_at >= since)
    prog = db.execute(
        select(Progress, Resource)
        .join(Resource, Resource.id == Progress.resource_id)
        .where(Progress.user_id == user.id)
    ).all()
    status_counts = Counter(p.status for p, _ in prog)
    by_provider = Counter(r.provider for _, r in prog)
    top_q = Counter(s.query.lower() for s in searches).most_common(8)
    return {
        "totals": {
            "minutes": sum(p.minutes_spent for p, _ in prog),
            "completed": status_counts.get("completed", 0),
            "in_progress": status_counts.get("ongoing", 0) + status_counts.get("started", 0),
            "bookmarks": db.scalar(
                select(func.count()).select_from(Bookmark).where(Bookmark.user_id == user.id)
            ),
            "searches": len(searches),
        },
        "daily": [
            {"date": d, "minutes": minutes[d], "events": events[d], "searches": per_day_search[d]}
            for d in labels
        ],
        "status": [{"name": k, "value": v} for k, v in status_counts.items()],
        "providers": [{"name": k, "value": v} for k, v in by_provider.most_common()],
        "top_queries": [{"query": q, "count": c} for q, c in top_q],
        "recent_searches": [
            {"query": s.query, "results": s.result_count, "at": s.created_at} for s in searches[:10]
        ],
        "activity": [
            {"kind": a.kind, "detail": a.detail, "minutes": a.minutes, "at": a.created_at}
            for a in sorted(acts, key=lambda a: a.created_at, reverse=True)[:15]
        ],
    }


@router.get("/dashboard")
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    summary = analytics(30, user, db)
    cont = db.execute(
        select(Progress, Resource)
        .join(Resource, Resource.id == Progress.resource_id)
        .where(Progress.user_id == user.id, Progress.status != "completed")
        .order_by(Progress.updated_at.desc())
        .limit(4)
    ).all()
    bms, prog = user_state(db, user)
    roadmaps = db.scalars(
        select(Roadmap).where(Roadmap.user_id == user.id).order_by(Roadmap.created_at.desc()).limit(3)
    ).all()
    return {
        "totals": summary["totals"],
        "daily": summary["daily"][-14:],
        "continue_learning": [to_out(r, bms, prog) for _, r in cont],
        "roadmaps": [
            {
                "id": r.id,
                "title": r.title,
                "progress_percent": round(100 * len(r.completed_stages) / max(len(r.data["stages"]), 1)),
            }
            for r in roadmaps
        ],
        "interests": user.interests,
    }
