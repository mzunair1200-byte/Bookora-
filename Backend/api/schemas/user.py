from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator
from typing import Optional

class UserBase(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None

class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=72)  # bcrypt ignores bytes past 72

class UserResponse(UserBase):
    id: int
    is_admin: bool
    is_developer: bool = False

    @field_validator("is_developer", mode="before")
    @classmethod
    def empty_means_no(cls, value):  # rows older than the column hold NULL
        return bool(value)

    model_config = ConfigDict(from_attributes=True)

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    email: str | None = None
