from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional


# ---- shared field checks (used by create and update) ----
def _clean_isbn(v: Optional[str]) -> Optional[str]:
    """ISBN-10 or ISBN-13; dashes and spaces are stripped. Empty -> None."""
    if not v:
        return None
    v = v.replace("-", "").replace(" ", "").upper()
    if len(v) not in (10, 13) or not v[:-1].isdigit() or not (v[-1].isdigit() or v[-1] == "X"):
        raise ValueError("ISBN must be 10 or 13 digits")
    return v


def _http_only(v: Optional[str]) -> Optional[str]:
    """Only web images: blocks javascript:/data:/file: URLs from reaching the app. Empty -> None."""
    if not v:
        return None
    if not v.startswith(("https://", "http://")):
        raise ValueError("cover_url must be an http(s) URL")
    return v


class _BookChecks(BaseModel):
    @field_validator("isbn", check_fields=False)
    @classmethod
    def check_isbn(cls, v):
        return _clean_isbn(v)

    @field_validator("cover_url", check_fields=False)
    @classmethod
    def check_cover_url(cls, v):
        return _http_only(v)


class BookBase(_BookChecks):
    title: str
    author: str
    price: float = Field(gt=0)
    category: str
    stock: int = Field(ge=0)
    description: Optional[str] = None
    isbn: Optional[str] = None  # optional, makes the cover lookup exact
    # Leave empty and the API looks a cover up on Open Library
    cover_url: Optional[str] = Field(default=None, max_length=500)


class BookCreate(BookBase):
    pass


class BookUpdate(_BookChecks):
    """Admin edit: every field optional, only the ones sent are changed."""
    title: Optional[str] = None
    author: Optional[str] = None
    price: Optional[float] = Field(default=None, gt=0)
    category: Optional[str] = None
    stock: Optional[int] = Field(default=None, ge=0)
    description: Optional[str] = None
    isbn: Optional[str] = None
    cover_url: Optional[str] = Field(default=None, max_length=500)


class BookResponse(BookBase):
    id: int

    model_config = ConfigDict(from_attributes=True)


class BookSummary(BaseModel):
    """The bits of a book the cart and order screens show next to a line item."""
    id: int
    title: str
    author: str
    category: Optional[str] = None
    cover_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
