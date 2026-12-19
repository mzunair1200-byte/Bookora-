from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from api.db.session import get_db
from api.models.order import Order, OrderItem
from api.models.book import Book
from api.models.user import User
from api.schemas.order import OrderResponse, OrderItemBase
from api.core.dependences import get_current_user

router = APIRouter(prefix="/orders", tags=["Orders"])


async def _load_order(db: AsyncSession, order_id: int) -> Order:
    """Re-fetch an order with its items eagerly loaded.

    Async SQLAlchemy can't lazy-load `order.items` while FastAPI serializes the
    response (MissingGreenlet), and `db.refresh()` doesn't load relationships.
    """
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id)
        .options(selectinload(Order.items))
        .execution_options(populate_existing=True)
    )
    return result.scalar_one()

# FR-3.1: Add book to cart
@router.post("/cart", response_model=OrderResponse)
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

    # 2. Find an existing "pending" order (the cart) or create a new one
    result = await db.execute(
        select(Order)
        .where(Order.user_id == current_user.id, Order.status == "pending")
        .options(selectinload(Order.items))
    )
    order = result.scalars().first()

    if not order:
        order = Order(user_id=current_user.id, total_price=0.0, status="pending")
        db.add(order)
        await db.flush() # Get order ID before adding items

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
        new_item = OrderItem(
            order_id=order.id, 
            book_id=book.id, 
            quantity=item_in.quantity, 
            price=book.price
        )
        db.add(new_item)

    await db.commit()

    # Keep the cart total live (sum of price-at-add-time x quantity)
    order = await _load_order(db, order.id)
    order.total_price = sum(i.price * i.quantity for i in order.items)
    await db.commit()
    return order

# FR-3.3: Place Order (Checkout)
@router.post("/checkout", response_model=OrderResponse)
async def checkout(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Get the pending order
    result = await db.execute(
        select(Order)
        .where(Order.user_id == current_user.id, Order.status == "pending")
        .options(selectinload(Order.items))
    )
    order = result.scalars().first()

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

    # 2. Finalize Order
    order.total_price = total
    order.status = "completed"

    await db.commit()
    return await _load_order(db, order.id)

# FR-3.5: View Order History
@router.get("/history", response_model=list[OrderResponse])
async def get_order_history(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    result = await db.execute(
        select(Order)
        .where(Order.user_id == current_user.id)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc())
    )
    return result.scalars().all()