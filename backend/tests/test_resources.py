from app.database import SessionLocal
from app.services.dedupe import url_key
from app.services.providers import ingest, parse_iso_duration


def test_search_relevance_and_semantic(client):
    r = client.get("/resources", params={"q": "docker containers"})
    assert r.status_code == 200
    items = r.json()["items"]
    assert items and "docker" in (items[0]["title"] + " ".join(items[0]["tags"])).lower()
    rel = [i["relevance"] for i in items]
    assert rel == sorted(rel, reverse=True)


def test_filters_sort_pagination(client):
    r = client.get(
        "/resources", params={"provider": "freecodecamp", "is_free": True, "difficulty": "beginner"}
    )
    assert all(
        i["provider"] == "freecodecamp" and i["is_free"] and i["difficulty"] == "beginner"
        for i in r.json()["items"]
    )
    r = client.get("/resources", params={"page_size": 5, "page": 2, "sort": "title"})
    body = r.json()
    assert len(body["items"]) == 5 and body["total"] > 10 and body["page"] == 2
    titles = [i["title"].lower() for i in body["items"]]
    assert titles == sorted(titles)
    r = client.get("/resources", params={"max_duration": 100, "sort": "duration_desc"})
    d = [i["duration_minutes"] for i in r.json()["items"]]
    assert all(x <= 100 for x in d) and d == sorted(d, reverse=True)
    assert client.get("/resources", params={"sort": "bogus"}).status_code == 422


def test_search_history_recorded_for_users(client, auth):
    client.get("/resources", params={"q": "python"}, headers=auth)
    a = client.get("/analytics", headers=auth).json()
    assert a["totals"]["searches"] == 1 and a["top_queries"][0]["query"] == "python"


def test_url_dedupe_normalisation():
    assert url_key("https://www.youtube.com/watch?v=abc&utm_source=x") == url_key("https://youtu.be/abc")
    assert url_key("http://Example.com/a/?utm_medium=z#frag") == url_key("https://example.com/a")


def test_ingest_skips_duplicates():
    item = {
        "title": "Docker Tutorial for Beginners",
        "description": "",
        "url": "https://youtu.be/3c-iBn73dDE",
        "provider": "youtube",
        "resource_type": "video",
        "difficulty": "beginner",
        "is_free": True,
        "duration_minutes": 10,
        "tags": [],
    }
    with SessionLocal() as db:
        from app.models import Resource

        before = db.query(Resource).count()
        ingest(
            db,
            [
                item,
                dict(
                    item,
                    url="https://www.youtube.com/watch?v=NEWVID1",
                    title="docker  tutorial for beginners!",
                ),
            ],
        )
        assert db.query(Resource).count() == before


def test_live_search_without_keys_warns_not_crashes(client, monkeypatch):
    from app.services import providers

    monkeypatch.setitem(
        providers.LIVE,
        "microsoft-learn",
        lambda q, limit=8: (_ for _ in ()).throw(providers.ProviderError("MS down")),
    )
    r = client.get("/resources", params={"q": "python", "live": True})
    assert r.status_code == 200 and r.json()["items"]
    warns = " ".join(r.json()["warnings"])
    assert "YouTube is not configured" in warns and "MS down" in warns


def test_live_results_are_stored(client, monkeypatch):
    from app.services import providers

    fake = {
        "title": "Brand New Rust Video",
        "description": "rust",
        "url": "https://www.youtube.com/watch?v=RUST1",
        "provider": "youtube",
        "resource_type": "video",
        "difficulty": "beginner",
        "is_free": True,
        "duration_minutes": 20,
        "tags": ["rust"],
    }
    monkeypatch.setitem(providers.LIVE, "youtube", lambda q, limit=8: [fake])
    monkeypatch.setitem(providers.LIVE, "microsoft-learn", lambda q, limit=8: [])
    r = client.get("/resources", params={"q": "rust", "live": True})
    assert any(i["title"] == "Brand New Rust Video" for i in r.json()["items"])


def test_parse_duration():
    assert (
        parse_iso_duration("PT1H2M10S") == 62
        and parse_iso_duration("PT45S") == 1
        and parse_iso_duration("x") is None
    )


def test_disabled_provider_hidden(client, admin_auth):
    client.patch("/admin/providers/udemy", headers=admin_auth, json={"enabled": False})
    items = client.get("/resources", params={"page_size": 50}).json()["items"]
    assert not any(i["provider"] == "udemy" for i in items)


def test_resource_detail_404(client):
    assert client.get("/resources/999999").status_code == 404
    assert client.get("/resources/1").status_code == 200
