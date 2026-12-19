from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from api.core.config import settings
from api.db.session import engine
from api.db.base import Base
from api.auth import router as auth_router
from api.books import router as book_router
from api.order import router as order_router
from api.admin import router as admin_router
from websocket import router as websocket_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # --- Startup Logic ---
    async with engine.begin() as conn:
        # Create tables if they don't exist
        await conn.run_sync(Base.metadata.create_all)
        # ...and add new nullable columns (e.g. books.cover_url) to older databases
        from api.db.migrate import add_missing_columns
        await conn.run_sync(add_missing_columns)
    
    from ai_agent.Agent.graph_setup import init_llm_tools
    async with init_llm_tools():
        # The 'yield' hands control over to FastAPI to actually run the app
        yield

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Backend for AI Bookstore & Tutor System",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"message": "Welcome to the Bookstore API"}


# Include all routers
app.include_router(auth_router)
app.include_router(book_router)
app.include_router(order_router)
app.include_router(admin_router)
app.include_router(websocket_router)
