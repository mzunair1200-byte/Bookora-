from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from api.db.session import get_db
from api.models.order import Order, OrderItem
from api.models.book import Book
from api.models.user import User
from api.schemas.order import OrderResponse, OrderItemBase, CartResponse, CartUpdate
from api.core.dependences import get_current_user

router = APIRouter(prefix="/orders", tags=["Orders"])


# ----------------------------------------------------------------- helpers
async def _load_order(db: AsyncSession, order_id: int) -> Order:
    """Re-fetch an order with its items eagerly loaded.

    Async SQLAlchemy can't lazy-load `order.items` while FastAPI serializes the
    response (MissingGreenlet), and `db.refresh()` doesn't load relationships.
    """
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id)
        .options(selectinload(Order.items).selectinload(OrderItem.book))
        .execution_options(populate_existing=True)
    )
    return result.scalar_one()


async def _get_cart_order(db: AsyncSession, user: User) -> Order | None:
    """The user's pending order (their cart), with items loaded, or None."""
    result = await db.execute(
        select(Order)
        .where(Order.user_id == user.id, Order.status == "pending")
        .options(selectinload(Order.items))
        .execution_options(populate_existing=True)
    )
    return result.scalars().first()


async def _cart_view(db: AsyncSession, order: Order | None) -> dict:
    """Shape the cart for the UI: each item joined with its book's title/author/stock."""
    if order is None or not order.items:
        return {"items": [], "item_count": 0, "total_price": 0.0}

    book_rows = await db.execute(select(Book).where(Book.id.in_([i.book_id for i in order.items])))
    books = {b.id: b for b in book_rows.scalars().all()}

    items = []
    for i in sorted(order.items, key=lambda x: x.id):
        b = books.get(i.book_id)
        items.append({
            "id": i.id, "book_id": i.book_id,
            "title": b.title if b else "(removed book)",
            "author": b.author if b else "",
            "quantity": i.quantity, "price": i.price,
            "stock": b.stock if b else 0,
            "category": b.category if b else None,
            "cover_url": b.cover_url if b else None,
        })
    return {
        "items": items,
        "item_count": sum(i["quantity"] for i in items),
        "total_price": round(sum(i["price"] * i["quantity"] for i in items), 2),
    }


async def _sync_total(db: AsyncSession, order: Order) -> Order:
    """Persist the cart total on the order row after any change to its items."""
    order = await _load_order(db, order.id)
    order.total_price = round(sum(i.price * i.quantity for i in order.items), 2)
    await db.commit()
    return order


# ----------------------------------------------------------------- cart
# FR-3.2: View cart
@router.get("/cart", response_model=CartResponse)
async def get_cart(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return await _cart_view(db, await _get_cart_order(db, current_user))


# FR-3.1: Add book to cart
@router.post("/cart", response_model=CartResponse)
async def add_to_cart(
    item_in: OrderItemBase,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Check if book exists and has stock
    book_result = await db.execute(select(Book).where(Book.id == item_in.book_id))
    book = book_result.scalars().first()
    if not book or book.stock < item_in.quantity:
        raise HTTPException(status_code=400, detail="Book not available or out of stock")

    # 2. Find the existing "pending" order (the cart) or create a new one
    order = await _get_cart_order(db, current_user)
    if not order:
        order = Order(user_id=current_user.id, total_price=0.0, status="pending")
        db.add(order)
        await db.flush()  # Get order ID before adding items

    # 3. Check if item already in cart, update quantity if it is
    item_result = await db.execute(
        select(OrderItem).where(OrderItem.order_id == order.id, OrderItem.book_id == book.id)
    )
    existing_item = item_result.scalars().first()

    if existing_item:
        # Re-check stock against the combined quantity, not just this request
        if book.stock < existing_item.quantity + item_in.quantity:
            raise HTTPException(status_code=400, detail="Not enough stock for the requested quantity")
        existing_item.quantity += item_in.quantity
    else:
        db.add(OrderItem(order_id=order.id, book_id=book.id, quantity=item_in.quantity, price=book.price))

    await db.commit()
    order = await _sync_total(db, order)
    return await _cart_view(db, order)


# FR-3.2: Change the quantity of a cart line
@router.patch("/cart/{book_id}", response_model=CartResponse)
async def update_cart_item(
    book_id: int,
    body: CartUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    order = await _get_cart_order(db, current_user)
    item = next((i for i in order.items if i.book_id == book_id), None) if order else None
    if not item:
        raise HTTPException(status_code=404, detail="That book is not in your cart")

    book = (await db.execute(select(Book).where(Book.id == book_id))).scalars().first()
    if not book or book.stock < body.quantity:
        raise HTTPException(status_code=400, detail="Not enough stock for the requested quantity")

    item.quantity = body.quantity
    await db.commit()
    order = await _sync_total(db, order)
    return await _cart_view(db, order)


# FR-3.2: Remove a book from the cart
@router.delete("/cart/{book_id}", response_model=CartResponse)
async def remove_from_cart(
    book_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    order = await _get_cart_order(db, current_user)
    item = next((i for i in order.items if i.book_id == book_id), None) if order else None
    if not item:
        raise HTTPException(status_code=404, detail="That book is not in your cart")

    await db.delete(item)
    await db.commit()
    order = await _sync_total(db, order)
    return await _cart_view(db, order)


# ----------------------------------------------------------------- checkout / history
# FR-3.3: Place Order (Checkout)
@router.post("/checkout", response_model=OrderResponse)
async def checkout(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    order = await _get_cart_order(db, current_user)
    if not order or not order.items:
        raise HTTPException(status_code=400, detail="Cart is empty")

    # Lock every book in the cart for the rest of this transaction (sorted by id
    # so two checkouts can't deadlock). A concurrent checkout of the same book now
    # waits here and then sees the already-reduced stock, so we can't oversell.
    book_ids = sorted({item.book_id for item in order.items})
    book_rows = await db.execute(
        select(Book).where(Book.id.in_(book_ids)).order_by(Book.id).with_for_update()
    )
    books = {b.id: b for b in book_rows.scalars().all()}

    total = 0.0
    for item in order.items:
        book = books.get(item.book_id)
        if book is None:
            raise HTTPException(status_code=400, detail="A book in your cart no longer exists")
        if book.stock < item.quantity:
            raise HTTPException(status_code=400, detail=f"Not enough stock for {book.title}")

        book.stock -= item.quantity
        total += item.price * item.quantity

    # Finalize Order
    order.total_price = round(total, 2)
    order.status = "completed"

    await db.commit()
    return await _load_order(db, order.id)


# FR-3.5: View Order History (the pending cart is not a past order)
@router.get("/history", response_model=list[OrderResponse])
async def get_order_history(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    result = await db.execute(
        select(Order)
        .where(Order.user_id == current_user.id, Order.status != "pending")
        .options(selectinload(Order.items).selectinload(OrderItem.book))
        .order_by(Order.created_at.desc())
    )
    return result.scalars().all()
