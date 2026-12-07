import re

from app.security import hash_password, verify_password
from app.services.mail import OUTBOX
from tests.conftest import register


def token_from_mail(idx=-1):
    return re.search(r"token=([\w.\-]+)", OUTBOX[idx]["body"]).group(1)


def test_argon2_hash_roundtrip():
    h = hash_password("s3cretPass!")
    assert h.startswith("$argon2")
    assert verify_password(h, "s3cretPass!")
    assert not verify_password(h, "wrong")


def test_register_login_me(client):
    data = register(client)
    assert data["user"]["role"] == "user" and data["user"]["is_verified"] is False
    assert "ls_refresh" in client.cookies
    r = client.post("/auth/login", json={"email": "USER@example.com", "password": "Password123!"})
    assert r.status_code == 200
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert me.json()["email"] == "user@example.com"


def test_duplicate_and_bad_login(client):
    register(client)
    assert (
        client.post(
            "/auth/register", json={"email": "user@example.com", "password": "Password123!", "name": "x"}
        ).status_code
        == 409
    )
    assert (
        client.post("/auth/login", json={"email": "user@example.com", "password": "nope"}).status_code == 401
    )
    assert (
        client.post("/auth/register", json={"email": "bad", "password": "short", "name": ""}).status_code
        == 422
    )


def test_protected_routes_need_token(client):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/bookmarks").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_refresh_cookie_flow_and_logout(client):
    register(client)
    r = client.post("/auth/refresh")
    assert r.status_code == 200 and r.json()["access_token"]
    # refresh token is HttpOnly and never in the JSON body
    assert "httponly" in r.headers["set-cookie"].lower()
    client.post("/auth/logout")
    assert client.post("/auth/refresh").status_code == 401


def test_access_token_cannot_be_used_as_refresh(client):
    data = register(client)
    client.cookies.clear()
    client.cookies.set("ls_refresh", data["access_token"], path="/auth")
    assert client.post("/auth/refresh").status_code == 401


def test_email_verification(client):
    data = register(client)
    assert OUTBOX[-1]["subject"].startswith("Verify")
    r = client.post("/auth/verify-email", json={"token": token_from_mail()})
    assert r.status_code == 200
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.json()["is_verified"] is True
    assert client.post("/auth/verify-email", json={"token": "bogus"}).status_code == 400


def test_forgot_and_reset_password(client):
    register(client)
    OUTBOX.clear()
    # unknown email gives identical response and sends nothing
    r1 = client.post("/auth/forgot-password", json={"email": "nobody@example.com"})
    assert r1.status_code == 200 and not OUTBOX
    r2 = client.post("/auth/forgot-password", json={"email": "user@example.com"})
    assert r2.json() == r1.json() and len(OUTBOX) == 1
    token = token_from_mail()
    assert (
        client.post("/auth/reset-password", json={"token": token, "password": "NewPassword456!"}).status_code
        == 200
    )
    # old password dead, new works, token is single-use, old refresh cookie revoked
    assert (
        client.post("/auth/login", json={"email": "user@example.com", "password": "Password123!"}).status_code
        == 401
    )
    assert (
        client.post(
            "/auth/login", json={"email": "user@example.com", "password": "NewPassword456!"}
        ).status_code
        == 200
    )
    assert (
        client.post("/auth/reset-password", json={"token": token, "password": "Another789!!"}).status_code
        == 400
    )


def test_reset_revokes_existing_sessions(client):
    register(client)
    old_cookie = client.cookies.get("ls_refresh")
    client.post("/auth/forgot-password", json={"email": "user@example.com"})
    client.post("/auth/reset-password", json={"token": token_from_mail(), "password": "NewPassword456!"})
    client.cookies.clear()
    client.cookies.set("ls_refresh", old_cookie, path="/auth")
    assert client.post("/auth/refresh").status_code == 401


def test_role_based_access(client, auth, admin_auth):
    assert client.get("/admin/stats").status_code == 401
    assert client.get("/admin/stats", headers=auth).status_code == 403
    assert client.get("/admin/stats", headers=admin_auth).status_code == 200


def test_change_password(client, auth):
    bad = client.post(
        "/auth/change-password", headers=auth, json={"current_password": "x", "new_password": "Whatever123!"}
    )
    assert bad.status_code == 400
    ok = client.post(
        "/auth/change-password",
        headers=auth,
        json={"current_password": "Password123!", "new_password": "Whatever123!"},
    )
    assert ok.status_code == 204
