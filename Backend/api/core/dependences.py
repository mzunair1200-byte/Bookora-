from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from api.db.session import get_db
from api.models.user import User
from api.core.config import settings

# This tells FastAPI where to look for the token (the login endpoint)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")

async def get_user_from_token(token: str, db: AsyncSession) -> User | None:
    """Return the user a JWT belongs to, or None if it's invalid/expired/unknown.

    Shared by the HTTP dependency below and the chat WebSocket (which can't use
    Depends(oauth2_scheme) because browsers can't set headers on a WebSocket).
    """
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        # The subject is the immutable user id, so changing your email
        # doesn't invalidate your own session.
        user_id = int(payload["sub"])
    except (JWTError, KeyError, ValueError, TypeError):
        return None
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalars().first()


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    user = await get_user_from_token(token, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user

async def get_current_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, 
            detail="The user does not have enough privileges"
        )
    return current_user

async def get_current_developer(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_developer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the developer can change who is an admin"
        )
    return current_user
