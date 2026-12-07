import json

from app.services import ai, ollama


def parse_sse(text):
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ")]


def test_status_when_ollama_down(client):
    assert client.get("/ai/status").json()["available"] is False


def test_recommendations_fallback(client, auth):
    client.patch("/users/me", headers=auth, json={"interests": ["docker", "kubernetes"], "goal": "devops"})
    r = client.get("/ai/recommendations", headers=auth).json()
    assert r["generated_by"] == "fallback" and r["items"] and r["items"][0]["reason"]


def test_recommendations_validate_llm_ids(client, auth, monkeypatch):
    client.patch("/users/me", headers=auth, json={"interests": ["python"]})
    cands = client.get("/resources", params={"q": "python"}, headers=auth).json()["items"]
    good = cands[0]["id"]
    reply = json.dumps(
        {"picks": [{"id": 424242, "reason": "hallucinated"}, {"id": good, "reason": "great fit"}]}
    )
    monkeypatch.setattr(ollama, "chat", lambda *a, **k: reply)
    r = client.get("/ai/recommendations", headers=auth).json()
    assert r["generated_by"] == "ollama"
    assert [i["resource"]["id"] for i in r["items"]] == [good]


def test_roadmap_fallback_and_progress(client, auth):
    r = client.post(
        "/ai/roadmaps", headers=auth, json={"goal": "python", "level": "beginner", "hours_per_week": 5}
    )
    assert r.status_code == 201
    rm = r.json()
    assert rm["generated_by"] == "fallback" and len(rm["stages"]) == 3 and rm["total_weeks"] > 0
    assert all(s["resources"] for s in rm["stages"])
    t = client.patch(f"/ai/roadmaps/{rm['id']}/stages/0", headers=auth, json={"completed": True}).json()
    assert t["progress_percent"] == 33 and t["completed_stages"] == [0]
    assert (
        client.patch(f"/ai/roadmaps/{rm['id']}/stages/9", headers=auth, json={"completed": True}).status_code
        == 404
    )
    assert len(client.get("/ai/roadmaps", headers=auth).json()) == 1
    assert client.delete(f"/ai/roadmaps/{rm['id']}", headers=auth).status_code == 204


def test_roadmap_llm_output_is_validated(client, auth, monkeypatch):
    bad = {
        "title": "T",
        "stages": [
            {"title": "S1", "duration_weeks": 999, "resource_ids": [1, 777777, "x"], "prerequisites": "oops"},
            {"description": "no title"},
        ],
    }
    monkeypatch.setattr(ollama, "chat", lambda *a, **k: "Sure! ```json\n" + json.dumps(bad) + "\n```")
    rm = client.post("/ai/roadmaps", headers=auth, json={"goal": "python"}).json()
    assert rm["generated_by"] == "ollama" and len(rm["stages"]) == 1
    s = rm["stages"][0]
    assert s["duration_weeks"] == 26 and s["prerequisites"] == []
    assert all(res["id"] in {1, *(res["id"] for res in s["resources"])} for res in s["resources"])
    assert 777777 not in s["resource_ids"]


def test_skill_gap(client, auth):
    r = client.post(
        "/ai/skill-gap", headers=auth, json={"role": "Backend Developer", "skills": ["Python", "git"]}
    )
    body = r.json()
    assert r.status_code == 200 and "python" in body["have"] and "docker" in body["missing"]
    assert 0 < body["match_percent"] < 100 and len(body["learning_path"]) == len(body["missing"])
    assert client.post("/ai/skill-gap", headers=auth, json={"role": "zzzzqq"}).status_code == 404


def test_chat_streams_tokens(client, auth, monkeypatch):
    monkeypatch.setattr(ollama, "chat_stream", lambda msgs: iter(["Learn ", "Docker ", "first."]))
    r = client.post("/ai/chat", headers=auth, json={"messages": [{"role": "user", "content": "docker"}]})
    assert r.headers["content-type"].startswith("text/event-stream")
    ev = parse_sse(r.text)
    assert [e["text"] for e in ev if e["type"] == "token"] == ["Learn ", "Docker ", "first."]
    assert ev[-1]["type"] == "done" and any(e["type"] == "sources" and e["resources"] for e in ev)


def test_chat_fallback_when_ollama_down(client, auth):
    r = client.post("/ai/chat", headers=auth, json={"messages": [{"role": "user", "content": "python"}]})
    ev = parse_sse(r.text)
    assert ev[0]["type"] == "error" and "offline" in ev[0]["message"]
    assert any(e["type"] == "sources" and e["resources"] for e in ev) and ev[-1]["type"] == "done"


def test_chat_requires_auth(client):
    assert client.post("/ai/chat", json={"messages": [{"role": "user", "content": "hi"}]}).status_code == 401


def test_extract_json():
    assert ollama.extract_json('noise {"a": 1} tail') == {"a": 1}
    assert ollama.extract_json("nothing") is None
    assert ai._match_role("senior backend dev") == "backend developer"
