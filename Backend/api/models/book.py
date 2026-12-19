from sqlalchemy import Column, Integer, String, Float, Text
from api.db.base import Base

class Book(Base):
    __tablename__ = "books"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True, nullable=False)
    author = Column(String, index=True, nullable=False)
    price = Column(Float, nullable=False)
    category = Column(String, index=True)
    stock = Column(Integer, default=0)
    description = Column(Text)  # Key for AI retrieval
    isbn = Column(String, nullable=True)       # optional, makes the cover lookup exact
    cover_url = Column(String, nullable=True)  # cover image; the app draws a generated cover when empty
