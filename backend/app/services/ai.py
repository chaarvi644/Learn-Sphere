"""AI features built on a local Ollama model, grounded with retrieval (RAG) over the resource DB.

Every feature validates model output against the database (IDs must exist, so links are real)
and falls back to deterministic logic when Ollama is unreachable or returns junk.
"""

import json
import logging
from collections.abc import Iterator

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Progress, Resource, User
from app.schemas import ResourceOut
from app.services import ollama
from app.services.search import search_resources, to_out, user_state

log = logging.getLogger(__name__)

ROLE_SKILLS: dict[str, list[str]] = {
    "frontend developer": [
        "html",
        "css",
        "javascript",
        "typescript",
        "react",
        "git",
        "testing",
        "accessibility",
    ],
    "backend developer": [
        "python",
        "sql",
        "rest apis",
        "docker",
        "git",
        "authentication",
        "testing",
        "linux",
    ],
    "full stack developer": [
        "javascript",
        "typescript",
        "react",
        "python",
        "sql",
        "rest apis",
        "docker",
        "git",
    ],
    "data analyst": ["sql", "excel", "python", "statistics", "data visualization", "pandas", "tableau"],
    "data scientist": [
        "python",
        "statistics",
        "machine learning",
        "pandas",
        "sql",
        "data visualization",
        "deep learning",
    ],
    "machine learning engineer": [
        "python",
        "machine learning",
        "deep learning",
        "pytorch",
        "mlops",
        "docker",
        "sql",
        "statistics",
    ],
    "devops engineer": ["linux", "docker", "kubernetes", "ci/cd", "git", "terraform", "aws", "monitoring"],
    "cloud engineer": ["aws", "azure", "linux", "networking", "terraform", "docker", "security", "python"],
    "cybersecurity analyst": [
        "networking",
        "linux",
        "security",
        "cryptography",
        "python",
        "incident response",
    ],
}


def _candidates(
    db: Session, user: User | None, query: str, k: int = 12, difficulty=None
) -> list[ResourceOut]:
    items, _ = search_resources(db, user, q=query, difficulty=difficulty, page_size=k)
    if not items:
        items, _ = search_resources(db, user, q="", sort="newest", page_size=k)
    return items


def _brief(items: list[ResourceOut]) -> str:
    return "\n".join(
        f"- id={r.id} | {r.title} | {r.provider} | {r.difficulty} | {r.resource_type} | "
        f"{'free' if r.is_free else 'paid'}"
        for r in items
    )


def _llm_json(system: str, user_msg: str) -> dict | None:
    try:
        text = ollama.chat(
            [{"role": "system", "content": system}, {"role": "user", "content": user_msg}], json_mode=True
        )
    except ollama.OllamaUnavailable as exc:
        log.warning("Ollama unavailable: %s", exc)
        return None
    return ollama.extract_json(text)


# ---------------- recommendations ----------------
def recommend(db: Session, user: User, n: int = 6) -> dict:
    query = " ".join([*user.interests, *user.skills, user.goal]).strip()
    done = {
        p.resource_id
        for p in db.scalars(select(Progress).where(Progress.user_id == user.id))
        if p.status == "completed"
    }
    cands = [c for c in _candidates(db, user, query or "beginner programming", k=15) if c.id not in done]
    by_id = {c.id: c for c in cands}
    picks: list[dict] = []
    generated_by = "fallback"
    if cands and query:
        data = _llm_json(
            "You recommend learning resources. Reply ONLY with JSON: "
            '{"picks":[{"id":<int>,"reason":"<one short sentence>"}]}. Use only ids from the list.',
            f"Learner goal: {user.goal or 'n/a'}\nInterests: {', '.join(user.interests) or 'n/a'}\n"
            f"Skills: {', '.join(user.skills) or 'n/a'}\nPick up to {n} resources:\n{_brief(cands)}",
        )
        for p in (data or {}).get("picks", []) if isinstance(data, dict) else []:
            try:
                rid = int(p.get("id"))
            except (TypeError, ValueError, AttributeError):
                continue
            if rid in by_id and rid not in {x["resource"].id for x in picks}:
                picks.append({"resource": by_id[rid], "reason": str(p.get("reason", ""))[:240]})
        if picks:
            generated_by = "ollama"
    if not picks:
        for c in cands[:n]:
            reason = "Matches your interests and goal." if query else "A popular place to start."
            picks.append({"resource": c, "reason": reason})
    return {"items": picks[:n], "generated_by": generated_by, "needs_profile": not query}


# ---------------- roadmap ----------------
def _fallback_roadmap(goal: str, level: str, hours: int, cands: list[ResourceOut]) -> dict:
    order = ["beginner", "intermediate", "advanced"]
    start = order.index(level)
    names = [
        ("Foundations", "beginner"),
        ("Core skills", "intermediate"),
        ("Advanced & real-world", "advanced"),
    ]
    stages = []
    for title, diff in names[start:]:
        picked = [c.id for c in cands if c.difficulty == diff][:3]
        stages.append(
            {
                "title": f"{title}: {goal}",
                "description": f"Work through {diff}-level material on {goal}.",
                "duration_weeks": max(1, round(10 / hours * 2)),
                "prerequisites": [] if not stages else [stages[-1]["title"]],
                "skills": [goal],
                "resource_ids": picked,
                "project": f"Build a small {diff}-level project that applies {goal}.",
            }
        )
    used = {i for s in stages for i in s["resource_ids"]}
    spare = [c.id for c in cands if c.id not in used]
    for s in stages:
        if not s["resource_ids"] and spare:
            s["resource_ids"] = [spare.pop(0)]
    return {
        "title": f"{goal} roadmap",
        "summary": f"A {len(stages)}-stage plan to learn {goal}.",
        "stages": stages,
    }


def _validate_roadmap(data: dict | None, valid_ids: set[int]) -> dict | None:
    if not isinstance(data, dict) or not isinstance(data.get("stages"), list) or not data["stages"]:
        return None
    stages = []
    for s in data["stages"][:8]:
        if not isinstance(s, dict) or not s.get("title"):
            continue
        try:
            weeks = min(max(int(s.get("duration_weeks", 2)), 1), 26)
        except (TypeError, ValueError):
            weeks = 2
        ids = []
        for x in s.get("resource_ids", []) if isinstance(s.get("resource_ids"), list) else []:
            try:
                if int(x) in valid_ids and int(x) not in ids:
                    ids.append(int(x))
            except (TypeError, ValueError):
                pass
        listy = lambda v: [str(i)[:100] for i in v][:8] if isinstance(v, list) else []  # noqa: E731
        stages.append(
            {
                "title": str(s["title"])[:150],
                "description": str(s.get("description", ""))[:500],
                "duration_weeks": weeks,
                "prerequisites": listy(s.get("prerequisites")),
                "skills": listy(s.get("skills")),
                "resource_ids": ids,
                "project": str(s.get("project", ""))[:300],
            }
        )
    if not stages:
        return None
    return {
        "title": str(data.get("title", ""))[:200],
        "summary": str(data.get("summary", ""))[:600],
        "stages": stages,
    }


def build_roadmap(db: Session, user: User, goal: str, level: str, hours: int) -> tuple[dict, str]:
    cands = _candidates(db, user, goal, k=15)
    valid = {c.id for c in cands}
    data = _validate_roadmap(
        _llm_json(
            "You design personalised learning roadmaps. Reply ONLY with JSON: "
            '{"title":str,"summary":str,"stages":[{"title":str,"description":str,"duration_weeks":int,'
            '"prerequisites":[str],"skills":[str],"resource_ids":[int],"project":str}]}. '
            "3-6 stages ordered from easiest to hardest. resource_ids must come from the provided list.",
            f"Goal: {goal}\nCurrent level: {level}\nHours per week: {hours}\nAvailable resources:\n{_brief(cands)}",
        ),
        valid,
    )
    by = "ollama"
    if not data:
        data, by = _fallback_roadmap(goal, level, hours, cands), "fallback"
    data["title"] = data.get("title") or f"{goal} roadmap"
    data["goal"], data["level"], data["hours_per_week"] = goal, level, hours
    data["total_weeks"] = sum(s["duration_weeks"] for s in data["stages"])
    return data, by


def expand_roadmap(db: Session, user: User, data: dict) -> dict:
    ids = {i for s in data["stages"] for i in s["resource_ids"]}
    rows = {r.id: r for r in db.scalars(select(Resource).where(Resource.id.in_(ids)))} if ids else {}
    bms, prog = user_state(db, user)
    stages = []
    for s in data["stages"]:
        stages.append(
            {**s, "resources": [to_out(rows[i], bms, prog) for i in s["resource_ids"] if i in rows]}
        )
    return {**data, "stages": stages}


# ---------------- skill gap ----------------
def _match_role(role: str) -> str | None:
    r = role.lower().strip()
    if r in ROLE_SKILLS:
        return r
    for key in ROLE_SKILLS:
        if r in key or key in r:
            return key
    words = set(r.split())
    best = max(ROLE_SKILLS, key=lambda k: len(words & set(k.split())))
    return best if words & set(best.split()) else None


def skill_gap(db: Session, user: User, role: str, skills: list[str] | None) -> dict:
    key = _match_role(role)
    source = "catalog"
    required = ROLE_SKILLS.get(key, []) if key else []
    if not required:
        data = _llm_json(
            'List the core skills for the job role. Reply ONLY with JSON: {"skills":[str]}', f"Role: {role}"
        )
        raw = data.get("skills") if isinstance(data, dict) else None
        required = [str(s).lower()[:60] for s in raw][:10] if isinstance(raw, list) else []
        source = "ollama"
        if not required:
            raise ValueError(f"Unknown role. Try one of: {', '.join(sorted(ROLE_SKILLS))}")
    have_src = [s.lower() for s in (skills if skills is not None else user.skills)]
    have = [s for s in required if any(s in h or h in s for h in have_src)]
    missing = [s for s in required if s not in have]
    path = [{"skill": m, "resources": _candidates(db, user, m, k=3)[:3]} for m in missing]
    match = round(100 * len(have) / len(required)) if required else 0
    summary = f"You match {match}% of the core skills for {key or role}. " + (
        f"Focus next on: {', '.join(missing[:3])}."
        if missing
        else "You cover all the core skills — build projects!"
    )
    return {
        "role": key or role,
        "required": required,
        "have": have,
        "missing": missing,
        "match_percent": match,
        "learning_path": path,
        "summary": summary,
        "required_source": source,
    }


# ---------------- assistant (streaming) ----------------
def _sse(obj: dict) -> str:
    return f"data: {json.dumps(obj)}\n\n"


def prepare_chat(db: Session, user: User, messages: list[dict]) -> tuple[list[dict], list[ResourceOut]]:
    """All DB work happens here, BEFORE streaming starts, so no connection is held open (or used
    after the request-scoped session is closed) while the model generates for 10-30 seconds."""
    last_user = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
    sources = _candidates(db, user, last_user, k=5)
    system = (
        "You are LearnSphere's learning assistant. Give concise, practical learning advice. "
        "When recommending resources, ONLY mention items from the list below by exact title; never invent links.\n"
        f"Relevant resources:\n{_brief(sources)}"
    )
    return [{"role": "system", "content": system}, *messages[-12:]], sources


def chat_events(payload: list[dict], sources: list[ResourceOut]) -> Iterator[str]:
    try:
        for piece in ollama.chat_stream(payload):
            yield _sse({"type": "token", "text": piece})
    except ollama.OllamaUnavailable as exc:
        log.warning("assistant: Ollama unavailable: %s", exc)
        yield _sse(
            {
                "type": "error",
                "message": "The local AI model is offline. Start Ollama (`ollama serve`) and pull the model, "
                "then try again. Here are matching resources:",
            }
        )
    yield _sse({"type": "sources", "resources": [s.model_dump(mode="json") for s in sources]})
    yield _sse({"type": "done"})
