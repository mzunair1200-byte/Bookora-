from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from datetime import datetime
from api.schemas.book import BookSummary

class OrderItemBase(BaseModel):
    book_id: int
    # Must be positive: a negative quantity would add stock and credit the buyer at checkout.
    quantity: int = Field(gt=0, le=20)

class OrderItemResponse(OrderItemBase):
    id: int
    price: float # Price at time of purchase
    book: Optional[BookSummary] = None  # None if the book was deleted later

    model_config = ConfigDict(from_attributes=True)

class OrderResponse(BaseModel):
    id: int
    user_id: int
    total_price: float
    status: str
    created_at: datetime
    items: List[OrderItemResponse]

    model_config = ConfigDict(from_attributes=True)

# ---- Cart (the user's single "pending" order, with book details for display) ----
class CartItemResponse(BaseModel):
    id: int
    book_id: int
    title: str
    author: str
    quantity: int
    price: float   # unit price captured when the book was added
    stock: int     # current stock, so the UI can stop the + button at the limit
    category: Optional[str] = None
    cover_url: Optional[str] = None


class CartUpdate(BaseModel):
    quantity: int = Field(gt=0, le=20)


class CartResponse(BaseModel):
    items: List[CartItemResponse]
    item_count: int      # total number of copies (sum of quantities)
    total_price: float
