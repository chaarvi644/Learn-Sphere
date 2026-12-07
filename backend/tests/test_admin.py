def test_admin_resource_crud_and_dedupe(client, admin_auth):
    body = {
        "title": "Rust Book",
        "description": "learn rust",
        "url": "https://doc.rust-lang.org/book/",
        "provider": "freecodecamp",
        "resource_type": "documentation",
        "difficulty": "beginner",
        "tags": ["rust"],
    }
    r = client.post("/admin/resources", headers=admin_auth, json=body)
    assert r.status_code == 201
    rid = r.json()["id"]
    assert client.post("/admin/resources", headers=admin_auth, json=body).status_code == 409
    assert (
        client.put(f"/admin/resources/{rid}", headers=admin_auth, json={"difficulty": "advanced"}).json()[
            "difficulty"
        ]
        == "advanced"
    )
    assert any(i["id"] == rid for i in client.get("/resources", params={"q": "rust"}).json()["items"])
    assert client.delete(f"/admin/resources/{rid}", headers=admin_auth).status_code == 204
    assert (
        client.post(
            "/admin/resources", headers=admin_auth, json={**body, "url": "javascript:alert(1)"}
        ).status_code
        == 422
    )


def test_admin_users(client, admin_auth, auth):
    users = client.get("/admin/users", headers=admin_auth).json()
    target = next(u for u in users if u["email"] == "user@example.com")
    r = client.patch(f"/admin/users/{target['id']}", headers=admin_auth, params={"role": "admin"})
    assert r.json()["role"] == "admin"
    client.patch(f"/admin/users/{target['id']}", headers=admin_auth, params={"is_active": False})
    assert client.get("/auth/me", headers=auth).status_code == 401  # disabled → token rejected
    me = next(u for u in users if u["email"] == "admin@example.com")
    assert (
        client.patch(f"/admin/users/{me['id']}", headers=admin_auth, params={"role": "user"}).status_code
        == 400
    )


def test_admin_categories_providers(client, admin_auth):
    c = client.post("/admin/categories", headers=admin_auth, json={"name": "Game Dev"})
    assert c.status_code == 201 and c.json()["slug"] == "game-dev"
    assert client.post("/admin/categories", headers=admin_auth, json={"name": "Game Dev"}).status_code == 409
    assert client.delete(f"/admin/categories/{c.json()['id']}", headers=admin_auth).status_code == 204
    provs = client.get("/admin/providers", headers=admin_auth).json()
    yt = next(p for p in provs if p["slug"] == "youtube")
    assert yt["configured"] is False and len(provs) == 10
    assert (
        client.patch("/admin/providers/nope", headers=admin_auth, json={"enabled": False}).status_code == 404
    )


def test_health_and_validation_shape(client):
    assert client.get("/health").json() == {"status": "ok"}
    r = client.post("/auth/login", json={"email": "x"})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)
