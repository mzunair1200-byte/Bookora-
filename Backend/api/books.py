from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_

# Database and Models
from api.db.session import get_db
from api.models.book import Book
from api.models.user import User  # <--- ADD THIS LINE TO FIX THE ERROR
from api.schemas.book import BookCreate, BookUpdate, BookResponse
from api.core.config import settings
from api import covers
import asyncio

# Security Dependencies
from api.core.dependences import get_current_admin

router = APIRouter(prefix="/books", tags=["Books"])

@router.post("/", response_model=BookResponse)
async def add_book(
    book_in: BookCreate, 
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin) # Now 'User' is recognized!
):
    new_book = Book(**book_in.model_dump())
    if not new_book.cover_url and settings.COVER_LOOKUP:
        new_book.cover_url = await covers.find_cover_url(new_book.title, new_book.author, new_book.isbn)
    db.add(new_book)
    await db.commit()
    await db.refresh(new_book)
    return new_book
# FR-1.2 & FR-1.3: View and Search Books
@router.get("/", response_model=list[BookResponse])
async def get_books(
    db: AsyncSession = Depends(get_db),
    search: str = Query(None),
    category: str = Query(None),
    skip: int = 0, # Number of records to skip
    limit: int = 20 # Number of records to return
):
    query = select(Book)
    if category:
        query = query.where(Book.category == category)
    if search:
        query = query.where(or_(
            Book.title.ilike(f"%{search}%"),
            Book.author.ilike(f"%{search}%")
        ))
    
    # Apply pagination
    query = query.offset(skip).limit(limit)
    
    result = await db.execute(query)
    return result.scalars().all()

# FR-1.4: Detailed information
@router.get("/{book_id}", response_model=BookResponse)
async def get_book_detail(book_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Book).where(Book.id == book_id))
    book = result.scalars().first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    return book

@router.patch("/{book_id}", response_model=BookResponse)
async def update_book(
    book_id: int,
    changes: BookUpdate,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    book = await db.get(Book, book_id)
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    for field, value in changes.model_dump(exclude_unset=True).items():
        setattr(book, field, value)
    await db.commit()
    await db.refresh(book)
    return book


@router.post("/covers/backfill")
async def backfill_covers(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Look up covers for every book that has none (e.g. books added before covers existed)."""
    rows = await db.execute(select(Book).where(Book.cover_url.is_(None)))
    books = rows.scalars().all()
    sem = asyncio.Semaphore(4)  # be polite to Open Library

    async def one(b: Book):
        async with sem:
            return b, await covers.find_cover_url(b.title, b.author, b.isbn)

    found = 0
    for book, url in await asyncio.gather(*(one(b) for b in books)):
        if url:
            book.cover_url = url
            found += 1
    await db.commit()
    return {"checked": len(books), "found": found, "missing": len(books) - found}


# Internal endpoint for AI system to fetch data for Vector Embeddings
@router.get("/export/raw", include_in_schema=False) # Hidden from public Swagger
async def export_books_for_ai(
    admin: User = Depends(get_current_admin), # Secure it
    db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(Book))
    books = result.scalars().all()
    # Return data in a format optimized for AI context
    return [
        {
            "id": b.id,
            "context_string": f"Title: {b.title}. Author: {b.author}. Category: {b.category}. Description: {b.description}"
        } 
        for b in books
    ]