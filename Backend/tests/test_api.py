import pytest
from tests.conftest import register_and_login, make_book

pytestmark = pytest.mark.asyncio


# ------------------------------------------------------------------ auth
async def test_short_password_rejected(client):
    r = await client.post("/auth/register", json={"email": "a@b.com", "password": "short"})
    assert r.status_code == 422


async def test_duplicate_email_rejected(client):
    await register_and_login(client)
    r = await client.post("/auth/register", json={"email": "user@example.com", "password": "password123"})
    assert r.status_code == 400


async def test_me_works_and_survives_email_change(client):
    h = await register_and_login(client)
    assert (await client.get("/auth/me", headers=h)).json()["email"] == "user@example.com"
    # Changing email must NOT invalidate the existing token (token holds the user id)
    r = await client.put("/auth/me", json={"email": "new@example.com"}, headers=h)
    assert r.status_code == 200
    r = await client.get("/auth/me", headers=h)
    assert r.status_code == 200 and r.json()["email"] == "new@example.com"


async def test_update_email_to_own_email_is_ok_but_not_someone_elses(client):
    h1 = await register_and_login(client, "one@example.com")
    await register_and_login(client, "two@example.com")
    assert (await client.put("/auth/me", json={"email": "one@example.com"}, headers=h1)).status_code == 200
    assert (await client.put("/auth/me", json={"email": "two@example.com"}, headers=h1)).status_code == 400


async def test_garbage_token_rejected(client):
    r = await client.get("/auth/me", headers={"Authorization": "Bearer not-a-token"})
    assert r.status_code == 401


# ------------------------------------------------------------------ books
async def test_only_admin_can_add_books(client):
    h = await register_and_login(client)
    r = await client.post("/books/", json={"title": "t", "author": "a", "price": 5, "category": "c", "stock": 1}, headers=h)
    assert r.status_code == 403


async def test_book_rejects_bad_price_and_stock(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    for bad in ({"price": 0, "stock": 1}, {"price": -5, "stock": 1}, {"price": 5, "stock": -1}):
        r = await client.post("/books/", json={"title": "t", "author": "a", "category": "c", **bad}, headers=admin)
        assert r.status_code == 422, bad


# ------------------------------------------------------------------ cart / checkout
@pytest.mark.parametrize("qty", [0, -5, 21])
async def test_cart_rejects_bad_quantity(client, qty):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin)
    h = await register_and_login(client)
    r = await client.post("/orders/cart", json={"book_id": book["id"], "quantity": qty}, headers=h)
    assert r.status_code == 422


async def test_cart_blocks_combined_quantity_over_stock(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, stock=3)
    h = await register_and_login(client)
    assert (await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 2}, headers=h)).status_code == 200
    # 2 + 2 = 4 > 3 in stock: each request alone looked fine before the fix
    r = await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 2}, headers=h)
    assert r.status_code == 400


async def test_checkout_deducts_stock_and_totals(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    b1 = await make_book(client, admin, stock=5, price=10.0, title="One")
    b2 = await make_book(client, admin, stock=2, price=4.5, title="Two")
    h = await register_and_login(client)
    await client.post("/orders/cart", json={"book_id": b1["id"], "quantity": 2}, headers=h)
    await client.post("/orders/cart", json={"book_id": b2["id"], "quantity": 2}, headers=h)

    r = await client.post("/orders/checkout", headers=h)
    assert r.status_code == 200
    assert r.json()["status"] == "completed"
    assert r.json()["total_price"] == pytest.approx(29.0)

    assert (await client.get(f"/books/{b1['id']}")).json()["stock"] == 3
    assert (await client.get(f"/books/{b2['id']}")).json()["stock"] == 0
    assert len((await client.get("/orders/history", headers=h)).json()) == 1


async def test_checkout_fails_when_stock_sold_out_meanwhile(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, stock=1)
    alice = await register_and_login(client, "alice@example.com")
    bob = await register_and_login(client, "bob@example.com")
    for h in (alice, bob):  # both can add the last copy to their cart...
        assert (await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 1}, headers=h)).status_code == 200
    assert (await client.post("/orders/checkout", headers=alice)).status_code == 200
    r = await client.post("/orders/checkout", headers=bob)  # ...but only one can buy it
    assert r.status_code == 400
    assert (await client.get(f"/books/{book['id']}")).json()["stock"] == 0


async def test_empty_cart_checkout(client):
    h = await register_and_login(client)
    assert (await client.post("/orders/checkout", headers=h)).status_code == 400


async def test_cart_total_is_live(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, stock=10, price=7.5)
    h = await register_and_login(client)
    r = await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 2}, headers=h)
    assert r.json()["total_price"] == pytest.approx(15.0)
    r = await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 1}, headers=h)
    assert r.json()["total_price"] == pytest.approx(22.5)
    assert r.json()["items"][0]["quantity"] == 3
