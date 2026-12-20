"""Admin dashboard API: stats, orders, user roles, deleting books, make_admin.py."""
import pytest
from tests.conftest import register_and_login, make_book


async def _buy(client, headers, book_id, qty=1):
    assert (await client.post("/orders/cart", json={"book_id": book_id, "quantity": qty}, headers=headers)).status_code == 200
    r = await client.post("/orders/checkout", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_admin_routes_need_admin(client):
    user = await register_and_login(client)
    for method, url in [("get", "/admin/stats"), ("get", "/admin/orders"), ("get", "/admin/users"), ("delete", "/books/1")]:
        assert (await getattr(client, method)(url, headers=user)).status_code == 403
    assert (await client.get("/admin/stats")).status_code == 401


async def test_sign_up_can_never_make_an_admin(client):
    r = await client.post("/auth/register", json={"email": "x@example.com", "password": "password123", "admin_secret": "x"})
    assert r.status_code == 200 and r.json()["is_admin"] is False and r.json()["is_developer"] is False


async def test_only_the_developer_manages_admins(client):
    await register_and_login(client, "dev@example.com", developer=True)
    admin = await register_and_login(client, "admin@example.com", admin=True)
    await register_and_login(client, "other@example.com")
    users = (await client.get("/admin/users", headers=admin)).json()  # admins can still see the list
    ids = {u["email"]: u["id"] for u in users}
    for target in ("other@example.com", "dev@example.com"):
        r = await client.patch(f"/admin/users/{ids[target]}", json={"is_admin": False}, headers=admin)
        assert r.status_code == 403


async def test_stats_count_only_completed_orders(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    buyer = await register_and_login(client, "buyer@example.com")
    a = await make_book(client, admin, stock=5, price=10.0, title="A")
    await make_book(client, admin, stock=0, price=5.0, title="Sold out")
    await _buy(client, buyer, a["id"], qty=2)
    # a pending cart must not count as revenue
    await client.post("/orders/cart", json={"book_id": a["id"], "quantity": 1}, headers=buyer)

    s = (await client.get("/admin/stats", headers=admin)).json()
    assert s["revenue"] == 20.0 and s["orders"] == 1 and s["units_sold"] == 2
    assert s["books"] == 2 and s["out_of_stock"] == 1
    assert s["users"] == 2 and s["admins"] == 1
    assert [b["title"] for b in s["low_stock"]] == ["Sold out", "A"]  # A has 3 left


async def test_orders_list_shows_customer_and_items(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    buyer = await register_and_login(client, "buyer@example.com")
    a = await make_book(client, admin, title="A")
    first = await _buy(client, buyer, a["id"])
    second = await _buy(client, buyer, a["id"], qty=2)

    orders = (await client.get("/admin/orders", headers=admin)).json()
    assert [o["id"] for o in orders] == [second["id"], first["id"]]  # newest first
    assert orders[0]["customer_email"] == "buyer@example.com"
    assert orders[0]["items"][0]["book"]["title"] == "A" and orders[0]["items"][0]["quantity"] == 2


async def test_promote_and_demote_users(client):
    admin = await register_and_login(client, "admin@example.com", developer=True)
    other = await register_and_login(client, "other@example.com")
    users = (await client.get("/admin/users", headers=admin)).json()
    assert [u["email"] for u in users] == ["admin@example.com", "other@example.com"]  # admins first
    other_id, admin_id = users[1]["id"], users[0]["id"]

    r = await client.patch(f"/admin/users/{other_id}", json={"is_admin": True}, headers=admin)
    assert r.status_code == 200 and r.json()["is_admin"] is True
    # the new admin's existing token works for admin routes right away
    assert (await client.get("/admin/stats", headers=other)).status_code == 200

    assert (await client.patch(f"/admin/users/{admin_id}", json={"is_admin": False}, headers=admin)).status_code == 400
    assert (await client.patch("/admin/users/999", json={"is_admin": True}, headers=admin)).status_code == 404
    r = await client.patch(f"/admin/users/{other_id}", json={"is_admin": False}, headers=admin)
    assert r.json()["is_admin"] is False
    assert (await client.get("/admin/stats", headers=other)).status_code == 403


async def test_delete_book_rules(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    buyer = await register_and_login(client, "buyer@example.com")
    sold = await make_book(client, admin, title="Sold")
    unsold = await make_book(client, admin, title="Unsold")
    await _buy(client, buyer, sold["id"])
    await client.post("/orders/cart", json={"book_id": unsold["id"], "quantity": 1}, headers=buyer)

    assert (await client.delete(f"/books/{sold['id']}", headers=admin)).status_code == 409
    assert (await client.delete(f"/books/{unsold['id']}", headers=admin)).status_code == 204
    assert (await client.get(f"/books/{unsold['id']}")).status_code == 404
    assert (await client.get("/orders/cart", headers=buyer)).json()["items"] == []  # removed from the cart too
    assert (await client.delete(f"/books/{unsold['id']}", headers=admin)).status_code == 404


async def test_book_list_limit_bounds(client):
    assert (await client.get("/books/?limit=500")).status_code == 422
    assert (await client.get("/books/?limit=200")).status_code == 200


async def test_make_admin_script(tmp_path, monkeypatch):
    """Run the real script against a throwaway SQLite file."""
    import asyncio, subprocess, sys, os
    from pathlib import Path
    from sqlalchemy.ext.asyncio import create_async_engine
    from api.db.base import Base
    import api.models.user, api.models.book, api.models.order  # noqa: F401

    url = f"sqlite+aiosqlite:///{tmp_path/'s.db'}"
    eng = create_async_engine(url)
    async with eng.begin() as c:
        await c.run_sync(Base.metadata.create_all)
        await c.exec_driver_sql("INSERT INTO users (email, full_name, hashed_password, is_admin) VALUES ('me@example.com', 'Me', 'x', 0)")
    await eng.dispose()

    backend = Path(__file__).resolve().parent.parent
    env = {**os.environ, "DATABASE_URL": url}
    run = lambda *a: subprocess.run([sys.executable, "make_admin.py", *a], cwd=backend, env=env, capture_output=True, text=True)

    r = run("me@example.com"); assert r.returncode == 0 and "now an admin" in r.stdout, r.stderr
    r = run("--list"); assert "me@example.com" in r.stdout
    r = run("nobody@example.com"); assert r.returncode == 1 and "Register in the app first" in r.stdout
    r = run("me@example.com", "--developer"); assert r.returncode == 0, r.stderr
    r = run("--list"); assert "(developer)" in r.stdout
    r = run("me@example.com", "--revoke"); assert "no longer an admin" in r.stdout
    r = run("--list"); assert "No admins yet." in r.stdout


async def test_edit_cannot_blank_required_fields(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    b = await make_book(client, admin)
    assert (await client.patch(f"/books/{b['id']}", json={"title": ""}, headers=admin)).status_code == 422
    assert (await client.patch(f"/books/{b['id']}", json={"stock": None}, headers=admin)).status_code == 422
    r = await client.patch(f"/books/{b['id']}", json={"stock": 9, "cover_url": ""}, headers=admin)
    assert r.status_code == 200 and r.json()["stock"] == 9 and r.json()["cover_url"] is None
