"""Admin-only endpoints for the dashboard: store stats, all orders, and user roles.

Book create/edit/delete live in api/books.py (also admin-only); this router is the
read-mostly "back office" view.
"""
from typing import List, Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.core.dependences import get_current_admin, get_current_developer
from api.db.session import get_db
from api.models.book import Book
from api.models.order import Order, OrderItem
from api.models.user import User
from api.schemas.order import OrderItemResponse

router = APIRouter(prefix="/admin", tags=["Admin"])

LOW_STOCK = 3  # at or below this many copies a book shows up in "Running low"


# ----------------------------------------------------------------- schemas
class LowStockBook(BaseModel):
    id: int
    title: str
    author: str
    stock: int
    cover_url: Optional[str] = None
    category: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class StoreStats(BaseModel):
    revenue: float          # sum of completed orders
    orders: int             # completed orders
    units_sold: int
    books: int
    out_of_stock: int
    users: int
    admins: int
    low_stock: List[LowStockBook]


class AdminOrder(BaseModel):
    id: int
    total_price: float
    created_at: datetime
    customer_email: str
    customer_name: Optional[str] = None
    items: List[OrderItemResponse]


class AdminUser(BaseModel):
    id: int
    email: str
    full_name: Optional[str] = None
    is_admin: bool
    is_developer: bool = False
    orders: int  # completed orders


class RoleUpdate(BaseModel):
    is_admin: bool


# ----------------------------------------------------------------- routes
@router.get("/stats", response_model=StoreStats)
async def stats(db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)):
    completed = Order.status == "completed"
    revenue, orders = (await db.execute(
        select(func.coalesce(func.sum(Order.total_price), 0.0), func.count(Order.id)).where(completed)
    )).one()
    units = (await db.execute(
        select(func.coalesce(func.sum(OrderItem.quantity), 0)).join(Order).where(completed)
    )).scalar_one()
    books, out = (await db.execute(
        select(func.count(Book.id), func.count(Book.id).filter(Book.stock <= 0))
    )).one()
    users, admins = (await db.execute(
        select(func.count(User.id), func.count(User.id).filter(User.is_admin.is_(True)))
    )).one()
    low = (await db.execute(
        select(Book).where(Book.stock <= LOW_STOCK).order_by(Book.stock, Book.title).limit(8)
    )).scalars().all()
    return StoreStats(
        revenue=round(float(revenue), 2), orders=orders, units_sold=int(units),
        books=books, out_of_stock=out, users=users, admins=admins, low_stock=low,
    )


@router.get("/orders", response_model=List[AdminOrder])
async def all_orders(
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Completed orders from every customer, newest first."""
    rows = (await db.execute(
        select(Order)
        .where(Order.status == "completed")
        .options(selectinload(Order.items).selectinload(OrderItem.book), selectinload(Order.user))
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(limit)
    )).scalars().all()
    return [
        AdminOrder(
            id=o.id, total_price=o.total_price, created_at=o.created_at,
            customer_email=o.user.email, customer_name=o.user.full_name,
            items=[OrderItemResponse.model_validate(i) for i in o.items],
        )
        for o in rows
    ]


@router.get("/users", response_model=List[AdminUser])
async def all_users(db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)):
    order_count = (
        select(Order.user_id, func.count(Order.id).label("n"))
        .where(Order.status == "completed").group_by(Order.user_id).subquery()
    )
    rows = (await db.execute(
        select(User, func.coalesce(order_count.c.n, 0))
        .outerjoin(order_count, order_count.c.user_id == User.id)
        .order_by(User.is_admin.desc(), User.id)
    )).all()
    return [
        AdminUser(id=u.id, email=u.email, full_name=u.full_name, is_admin=bool(u.is_admin),
                  is_developer=bool(u.is_developer), orders=n)
        for u, n in rows
    ]


@router.patch("/users/{user_id}", response_model=AdminUser)
async def set_role(
    user_id: int,
    body: RoleUpdate,
    db: AsyncSession = Depends(get_db),
    developer: User = Depends(get_current_developer),
):
    """Make someone an admin, or take it away (developer only). You can't change your
    own role, so the store can never lock itself out."""
    if user_id == developer.id:
        raise HTTPException(status_code=400, detail="You can't change your own role")
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.is_developer:
        raise HTTPException(status_code=400, detail="A developer's role can't be changed here")
    user.is_admin = body.is_admin
    await db.commit()
    n = (await db.execute(
        select(func.count(Order.id)).where(Order.user_id == user.id, Order.status == "completed")
    )).scalar_one()
    return AdminUser(id=user.id, email=user.email, full_name=user.full_name, is_admin=user.is_admin, orders=n)
