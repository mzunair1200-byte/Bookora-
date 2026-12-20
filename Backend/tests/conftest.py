"""Shared fixtures: an in-memory SQLite database and the real API routers.

We deliberately build a small FastAPI app from the routers instead of importing
main.py, because main.py also boots the AI tutor (Groq/Tavily keys, FAISS index).
"""
import os

# Settings are read at import time, so set them before importing anything from api.*
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("SECRET_KEY", "test-secret")
# Never call Open Library from tests; test_covers.py patches the lookup explicitly
os.environ.setdefault("COVER_LOOKUP", "false")
# Dummy keys so the agent modules import; tests never call Groq/Tavily
os.environ.setdefault("GROQ_API_KEY", "test-key")
os.environ.setdefault("TAVILY_API_KEY", "test-key")

import httpx
import pytest_asyncio
from fastapi import FastAPI
from sqlalchemy import update
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.pool import StaticPool

from api.db.base import Base
from api.db.session import get_db
from api.auth import router as auth_router
from api.books import router as book_router
from api.order import router as order_router
from api.admin import router as admin_router
from api.models.user import User


@pytest_asyncio.fixture
async def client():
    # StaticPool keeps one shared connection so the in-memory DB survives across sessions
    engine = create_async_engine(
        "sqlite+aiosqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async def override_get_db():
        async with Session() as session:
            yield session

    app = FastAPI()
    for r in (auth_router, book_router, order_router, admin_router):
        app.include_router(r)
    app.dependency_overrides[get_db] = override_get_db

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        c.db = Session  # lets tests grant roles, which no endpoint does for a first admin
        yield c
    await engine.dispose()


async def register_and_login(client, email="user@example.com", password="password123", admin=False, developer=False):
    """Create a user and return Authorization headers for them."""
    body = {"email": email, "password": password, "full_name": "Test User"}
    r = await client.post("/auth/register", json=body)
    assert r.status_code == 200, r.text
    if admin or developer:
        async with client.db() as db:
            await db.execute(update(User).where(User.email == email).values(is_admin=True, is_developer=developer))
            await db.commit()
    r = await client.post("/auth/login", data={"username": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def make_book(client, admin_headers, stock=5, price=10.0, title="Learning React"):
    r = await client.post(
        "/books/",
        json={"title": title, "author": "A. Writer", "price": price, "category": "Tech", "stock": stock},
        headers=admin_headers,
    )
    assert r.status_code == 200, r.text
    return r.json()
