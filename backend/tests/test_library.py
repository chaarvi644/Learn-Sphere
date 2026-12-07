def test_bookmarks(client, auth):
    assert client.post("/bookmarks", headers=auth, json={"resource_id": 1}).status_code == 201
    client.post("/bookmarks", headers=auth, json={"resource_id": 1})  # idempotent
    assert len(client.get("/bookmarks", headers=auth).json()) == 1
    assert client.get("/resources/1", headers=auth).json()["is_bookmarked"] is True
    assert client.delete("/bookmarks/1", headers=auth).status_code == 204
    assert client.get("/bookmarks", headers=auth).json() == []
    assert client.post("/bookmarks", headers=auth, json={"resource_id": 99999}).status_code == 404


def test_collections_and_isolation(client, auth):
    c = client.post("/collections", headers=auth, json={"name": "Backend"}).json()
    r = client.post(f"/collections/{c['id']}/items", headers=auth, json={"resource_id": 2})
    assert [x["id"] for x in r.json()["resources"]] == [2]
    other = client.post(
        "/auth/register", json={"email": "o@example.com", "password": "Password123!", "name": "O"}
    ).json()
    oh = {"Authorization": f"Bearer {other['access_token']}"}
    assert client.get("/collections", headers=oh).json() == []
    assert client.delete(f"/collections/{c['id']}", headers=oh).status_code == 404
    assert client.delete(f"/collections/{c['id']}", headers=auth).status_code == 204


def test_notes(client, auth):
    assert (
        client.put("/notes/3", headers=auth, json={"content": "remember joins"}).json()["content"]
        == "remember joins"
    )
    client.put("/notes/3", headers=auth, json={"content": "updated"})
    notes = client.get("/notes", headers=auth).json()
    assert len(notes) == 1 and notes[0]["content"] == "updated" and notes[0]["resource_title"]
    assert client.delete("/notes/3", headers=auth).status_code == 204
    assert client.get("/notes/3", headers=auth).json() is None


def test_progress_and_analytics(client, auth):
    client.put("/progress/1", headers=auth, json={"status": "ongoing", "add_minutes": 30})
    r = client.put("/progress/1", headers=auth, json={"status": "completed", "add_minutes": 15})
    assert r.json()["minutes_spent"] == 45 and r.json()["completed_at"]
    client.put("/progress/2", headers=auth, json={"status": "started"})
    a = client.get("/analytics", headers=auth).json()
    assert a["totals"]["completed"] == 1 and a["totals"]["in_progress"] == 1 and a["totals"]["minutes"] == 45
    assert sum(d["minutes"] for d in a["daily"]) == 45
    d = client.get("/dashboard", headers=auth).json()
    assert len(d["continue_learning"]) == 1
    assert client.put("/progress/1", headers=auth, json={"status": "bogus"}).status_code == 422


def test_profile_update(client, auth):
    r = client.patch(
        "/users/me",
        headers=auth,
        json={"goal": "Become a data analyst", "interests": ["sql", " python ", ""], "skills": ["excel"]},
    )
    assert r.json()["interests"] == ["sql", "python"] and r.json()["goal"].startswith("Become")
