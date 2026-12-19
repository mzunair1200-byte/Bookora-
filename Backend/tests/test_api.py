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


# ------------------------------------------------------------------ cart screen endpoints
async def test_get_cart_empty_then_with_details(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, stock=4, price=12.0, title="Clean Code")
    h = await register_and_login(client)
    assert (await client.get("/orders/cart", headers=h)).json() == {"items": [], "item_count": 0, "total_price": 0.0}

    await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 2}, headers=h)
    cart = (await client.get("/orders/cart", headers=h)).json()
    assert cart["item_count"] == 2 and cart["total_price"] == pytest.approx(24.0)
    assert cart["items"][0]["title"] == "Clean Code" and cart["items"][0]["stock"] == 4


async def test_update_cart_quantity(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, stock=3, price=10.0)
    h = await register_and_login(client)
    await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 1}, headers=h)

    r = await client.patch(f"/orders/cart/{book['id']}", json={"quantity": 3}, headers=h)
    assert r.status_code == 200 and r.json()["total_price"] == pytest.approx(30.0)
    # over stock / invalid / not in cart
    assert (await client.patch(f"/orders/cart/{book['id']}", json={"quantity": 4}, headers=h)).status_code == 400
    assert (await client.patch(f"/orders/cart/{book['id']}", json={"quantity": 0}, headers=h)).status_code == 422
    assert (await client.patch("/orders/cart/9999", json={"quantity": 1}, headers=h)).status_code == 404


async def test_remove_from_cart_and_carts_are_per_user(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin, stock=5)
    alice = await register_and_login(client, "alice@example.com")
    bob = await register_and_login(client, "bob@example.com")
    await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 1}, headers=alice)

    # Bob can't see or touch Alice's cart
    assert (await client.get("/orders/cart", headers=bob)).json()["items"] == []
    assert (await client.delete(f"/orders/cart/{book['id']}", headers=bob)).status_code == 404

    r = await client.delete(f"/orders/cart/{book['id']}", headers=alice)
    assert r.status_code == 200 and r.json()["items"] == [] and r.json()["total_price"] == 0
    assert (await client.post("/orders/checkout", headers=alice)).status_code == 400  # empty now


async def test_history_excludes_pending_cart(client):
    admin = await register_and_login(client, "admin@example.com", admin=True)
    book = await make_book(client, admin)
    h = await register_and_login(client)
    await client.post("/orders/cart", json={"book_id": book["id"], "quantity": 1}, headers=h)
    assert (await client.get("/orders/history", headers=h)).json() == []
    await client.post("/orders/checkout", headers=h)
    assert len((await client.get("/orders/history", headers=h)).json()) == 1
