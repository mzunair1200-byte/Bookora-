from sqlalchemy import Column, Integer, String, Boolean, Date
from sqlalchemy.orm import relationship
from api.db.base import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    is_admin = Column(Boolean, default=False)
    # The one role above admin: only a developer can give or take away admin.
    # Nullable so migrate.py can add it to an existing database; set only by make_admin.py.
    is_developer = Column(Boolean, default=False, nullable=True)
    
    # Tutor questions asked on `chat_day`, for the daily limit (nullable: added by migrate.py)
    chat_day = Column(Date, nullable=True)
    chat_count = Column(Integer, nullable=True)

    orders = relationship("Order", back_populates="user")