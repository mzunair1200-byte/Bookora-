"""Book covers: validation, Open Library lookup (mocked), admin edit/backfill, cover info on cart + orders."""
import httpx
import pytest
from sqlalchemy import create_engine, text

from api import covers
from api.core.config import settings
from api.db.migrate import add_missing_columns
from tests.conftest import register_and_login, make_book

BOOK = {"title": "Fluent Python", "author": "Luciano Ramalho", "price": 50, "category": "Python", "stock": 3}


@pytest.fixture
def lookup_on(monkeypatch):
    monkeypatch.setattr(settings, "COVER_LOOKUP", True)


def fake_open_library(handler):
    """Route covers.find_cover_url's HTTP calls to `handler` instead of the internet."""
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return real(*args, **kwargs)
    return factory


# ------------------------------------------------------------------ validation
@pytest.mark.parametrize("bad", [
    {"cover_url": "javascript:alert(1)"},
    {"cover_url": "data:image/png;base64,xx"},
    {"isbn": "12345"},
    {"isbn": "97801234567AB"},
])
async def test_rejects_bad_cover_url_and_isbn(client, bad):
    admin = await register_and_login(client, "a@x.com", admin=True)
    r = await client.post("/books/", json={**BOOK, **bad}, headers=admin)
    assert r.status_code == 422


async def test_isbn_is_normalised_and_explicit_cover_kept(client, lookup_on, monkeypatch):
    async def boom(*a, **k):
        raise AssertionError("should not look up when a cover is given")
    monkeypatch.setattr(covers, "find_cover_url", boom)
    admin = await register_and_login(client, "a@x.com", admin=True)
    r = await client.post("/books/", json={**BOOK, "isbn": "978-1-4920-5635-5",
                                            "cover_url": "https://img.example/fp.jpg"}, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["isbn"] == "9781492056355"
    assert r.json()["cover_url"] == "https://img.example/fp.jpg"


# ------------------------------------------------------------------ lookup
async def test_lookup_by_search(monkeypatch):
    def handler(req):
        assert req.url.path == "/search.json" and req.url.params["title"] == "Fluent Python"
        return httpx.Response(200, json={"docs": [{}, {"cover_i": 42}]})
    monkeypatch.setattr(covers.httpx, "AsyncClient", fake_open_library(handler))
    assert await covers.find_cover_url("Fluent Python", "Ramalho") == "https://covers.openlibrary.org/b/id/42-L.jpg"


async def test_lookup_prefers_isbn_then_falls_back(monkeypatch):
    seen = []
    def handler(req):
        seen.append(req.url.path)
        if req.method == "HEAD":
            return httpx.Response(404)  # no cover for this ISBN
        return httpx.Response(200, json={"docs": [{"cover_i": 7}]})
    monkeypatch.setattr(covers.httpx, "AsyncClient", fake_open_library(handler))
    assert await covers.find_cover_url("T", "A", isbn="9781492056355") == "https://covers.openlibrary.org/b/id/7-L.jpg"
    assert seen == ["/b/isbn/9781492056355-L.jpg", "/search.json"]


async def test_lookup_network_failure_returns_none(monkeypatch):
    def handler(req):
        raise httpx.ConnectError("offline")
    monkeypatch.setattr(covers.httpx, "AsyncClient", fake_open_library(handler))
    assert await covers.find_cover_url("T", "A") is None


async def test_create_book_fills_cover(client, lookup_on, monkeypatch):
    async def fake(title, author, isbn=None):
        return f"https://covers.example/{title.replace(' ', '_')}.jpg"
    monkeypatch.setattr(covers, "find_cover_url", fake)
    admin = await register_and_login(client, "a@x.com", admin=True)
    r = await client.post("/books/", json=BOOK, headers=admin)
    assert r.json()["cover_url"] == "https://covers.example/Fluent_Python.jpg"


# ------------------------------------------------------------------ admin edit + backfill
async def test_admin_patch_and_backfill(client, lookup_on, monkeypatch):
    admin = await register_and_login(client, "a@x.com", admin=True)
    user = await register_and_login(client, "u@x.com")
    monkeypatch.setattr(covers, "find_cover_url", lambda *a, **k: _none())
    b1 = await make_book(client, admin, title="Has No Cover")
    b2 = await make_book(client, admin, title="Also None")
    assert b1["cover_url"] is None

    # Users can't edit books; admins can, and only the sent fields change
    assert (await client.patch(f"/books/{b1['id']}", json={"stock": 1}, headers=user)).status_code == 403
    r = await client.patch(f"/books/{b1['id']}", json={"cover_url": "https://img.example/1.jpg"}, headers=admin)
    assert r.json()["cover_url"] == "https://img.example/1.jpg" and r.json()["stock"] == b1["stock"]

    async def fake(title, author, isbn=None):
        return "https://img.example/found.jpg" if title == "Also None" else None
    monkeypatch.setattr(covers, "find_cover_url", fake)
    r = await client.post("/books/covers/backfill", headers=admin)
    assert r.json() == {"checked": 1, "found": 1, "missing": 0}
    assert (await client.get(f"/books/{b2['id']}")).json()["cover_url"] == "https://img.example/found.jpg"
    assert (await client.post("/books/covers/backfill", headers=user)).status_code == 403


async def _none():
    return None


# ------------------------------------------------------------------ cart + orders carry cover info
async def test_cart_and_history_include_book_info(client):
    admin = await register_and_login(client, "a@x.com", admin=True)
    user = await register_and_login(client, "u@x.com")
    r = await client.post("/books/", json={**BOOK, "cover_url": "https://img.example/fp.jpg"}, headers=admin)
    book = r.json()
    await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 2}, headers=user)

    item = (await client.get("/orders/cart", headers=user)).json()["items"][0]
    assert item["cover_url"] == "https://img.example/fp.jpg" and item["category"] == "Python"

    order = (await client.post("/orders/checkout", headers=user)).json()
    assert order["items"][0]["book"]["title"] == "Fluent Python"
    hist = (await client.get("/orders/history", headers=user)).json()
    assert hist[0]["items"][0]["book"] == {
        "id": book["id"], "title": "Fluent Python", "author": "Luciano Ramalho",
        "category": "Python", "cover_url": "https://img.example/fp.jpg",
    }


# ------------------------------------------------------------------ migration
def test_migration_adds_new_columns_to_old_db(tmp_path):
    eng = create_engine(f"sqlite:///{tmp_path/'old.db'}")
    with eng.begin() as c:
        # A books table from before isbn/cover_url existed
        c.execute(text("CREATE TABLE books (id INTEGER PRIMARY KEY, title VARCHAR NOT NULL, author VARCHAR NOT NULL,"
                       " price FLOAT NOT NULL, category VARCHAR, stock INTEGER, description TEXT)"))
        added = add_missing_columns(c)
        assert set(added) == {"books.isbn", "books.cover_url", "books.cover_image", "books.cover_type"}
        assert add_missing_columns(c) == []  # running again is a no-op
        cols = [r[1] for r in c.execute(text("PRAGMA table_info(books)"))]
    assert "cover_url" in cols and "isbn" in cols


async def test_cover_upload_and_serve(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, title="Upload Me")
    url = f"/books/{book['id']}/cover"
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 20

    bad = await client.post(url, headers=admin, files={"file": ("x.png", b"<svg/>", "image/png")})
    assert bad.status_code == 415
    ok = await client.post(url, headers=admin, files={"file": ("x.png", png, "image/png")})
    assert ok.status_code == 200 and f"/books/{book['id']}/cover?v=" in ok.json()["cover_url"]
    got = await client.get(url)
    assert got.content == png and got.headers["content-type"] == "image/png"
    assert (await client.post(url, files={"file": ("x.png", png, "image/png")})).status_code == 401
