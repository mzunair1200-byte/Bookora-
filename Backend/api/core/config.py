from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent

class Settings(BaseSettings):
    PROJECT_NAME: str = "AI Bookstore"
    DATABASE_URL: str
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day
    CHAT_DAILY_LIMIT: int = 3  # tutor questions per user per day (UTC); 0 = no limit. Developers are exempt
    SQL_ECHO: bool = False  # set SQL_ECHO=true in .env to log every SQL statement
    COVER_LOOKUP: bool = True  # look up missing book covers on Open Library

    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

settings = Settings()