from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
import hashlib
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_, delete, func

# Database and Models
from api.db.session import get_db
from api.models.book import Book
from api.models.user import User
from api.models.order import Order, OrderItem
from api.schemas.book import BookCreate, BookUpdate, BookResponse
from api.core.config import settings
from api import covers
import asyncio

# Security Dependencies
from api.core.dependences import get_current_admin

router = APIRouter(prefix="/books", tags=["Books"])

MAX_COVER_BYTES = 2 * 1024 * 1024


def _image_type(data: bytes) -> str | None:
    """Trust the file's first bytes, not the name or header the client sent."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None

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
    skip: int = Query(0, ge=0),     # number of records to skip
    limit: int = Query(100, ge=1, le=200),  # number of records to return (admin list asks for more)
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
    query = query.order_by(Book.id).offset(skip).limit(limit)
    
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
    updates = changes.model_dump(exclude_unset=True)
    blanked = [f for f in ("title", "author", "price", "category", "stock") if f in updates and updates[f] in (None, "")]
    if blanked:  # these columns can't be empty; clearing one would crash the save
        raise HTTPException(status_code=422, detail=f"{blanked[0]} can't be empty")
    for field, value in updates.items():
        setattr(book, field, value)
    await db.commit()
    await db.refresh(book)
    return book


@router.post("/{book_id}/cover", response_model=BookResponse)
async def upload_cover(
    book_id: int,
    file: UploadFile,
    request: Request,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    book = await db.get(Book, book_id)
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    data = await file.read(MAX_COVER_BYTES + 1)
    if len(data) > MAX_COVER_BYTES:
        raise HTTPException(status_code=413, detail="Picture must be 2 MB or smaller")
    kind = _image_type(data)
    if not kind:
        raise HTTPException(status_code=415, detail="Upload a JPG, PNG or WebP picture")
    book.cover_image, book.cover_type = data, kind
    # The version in the URL makes browsers fetch a replaced picture instead of a cached one
    version = hashlib.sha1(data).hexdigest()[:8]
    book.cover_url = f"{request.url_for('get_cover', book_id=book_id)}?v={version}"
    await db.commit()
    await db.refresh(book)
    return book


@router.get("/{book_id}/cover", name="get_cover")
async def get_cover(book_id: int, db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(Book.cover_image, Book.cover_type).where(Book.id == book_id))).first()
    if not row or not row.cover_image:
        raise HTTPException(status_code=404, detail="No picture for this book")
    return Response(row.cover_image, media_type=row.cover_type,
                    headers={"Cache-Control": "public, max-age=31536000", "X-Content-Type-Options": "nosniff"})


@router.delete("/{book_id}", status_code=204)
async def delete_book(
    book_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Delete a book nobody has bought yet. Sold books stay (orders point at them):
    set their stock to 0 instead. The book is also taken out of anyone's cart."""
    book = await db.get(Book, book_id)
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    sold = (await db.execute(
        select(func.count(OrderItem.id)).join(Order)
        .where(OrderItem.book_id == book_id, Order.status == "completed")
    )).scalar_one()
    if sold:
        raise HTTPException(status_code=409, detail="This book has been ordered, so it can't be deleted. Set its stock to 0 to stop selling it.")
    cart_orders = select(Order.id).where(Order.status == "pending")
    await db.execute(delete(OrderItem).where(OrderItem.book_id == book_id, OrderItem.order_id.in_(cart_orders)))
    await db.delete(book)
    await db.commit()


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