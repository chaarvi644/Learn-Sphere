import os

os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")  # CI sets a Postgres URL
os.environ["SECRET_KEY"] = "test-secret-key-test-secret-key-1234"
os.environ["ADMIN_EMAIL"] = "admin@example.com"
os.environ["ADMIN_PASSWORD"] = "AdminPass123!"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["OLLAMA_BASE_URL"] = "http://127.0.0.1:9"  # nothing listens → "Ollama down"
os.environ["YOUTUBE_API_KEY"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.mail import OUTBOX  # noqa: E402
from app.services.seed import seed_all  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed_all(db)
    OUTBOX.clear()
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(client, email="user@example.com", password="Password123!", name="Test User"):
    r = client.post("/auth/register", json={"email": email, "password": password, "name": name})
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture
def auth(client):
    data = register(client)
    return {"Authorization": f"Bearer {data['access_token']}"}


@pytest.fixture
def admin_auth(client):
    r = client.post("/auth/login", json={"email": "admin@example.com", "password": "AdminPass123!"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
