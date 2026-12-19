from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime

class OrderItemBase(BaseModel):
    book_id: int
    # Must be positive: a negative quantity would add stock and credit the buyer at checkout.
    quantity: int = Field(gt=0, le=20)

class OrderItemResponse(OrderItemBase):
    id: int
    price: float # Price at time of purchase

    class Config:
        from_attributes = True

class OrderResponse(BaseModel):
    id: int
    user_id: int
    total_price: float
    status: str
    created_at: datetime
    items: List[OrderItemResponse]

    class Config:
        from_attributes = True