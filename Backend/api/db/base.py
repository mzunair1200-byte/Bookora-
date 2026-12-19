from sqlalchemy.orm import DeclarativeBase

class Base(DeclarativeBase):
    pass

# Import all models here so Alembic can find them
from api.models.user import User
from api.models.book import Book
from api.models.order import Order, OrderItem