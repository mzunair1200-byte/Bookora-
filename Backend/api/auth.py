import secrets
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from api.db.session import get_db
from api.models.user import User
from api.schemas.user import UserCreate, UserResponse, Token, UserUpdate
from api.core.security import get_password_hash, verify_password, create_access_token
from api.core.config import settings
from api.core.dependences import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/register", response_model=UserResponse)
async def register(user_in: UserCreate, db: AsyncSession = Depends(get_db)):
    """Register a new user"""
    # 1. Check if user already exists
    result = await db.execute(select(User).where(User.email == user_in.email))
    user = result.scalars().first()
    if user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # 2. Hash the password
    hashed_pw = get_password_hash(user_in.password)
    
    # 3. Create the new User object
    # Admin sign-up only works when ADMIN_SECRET is set and matches exactly
    # (compare_digest: same speed for right and wrong guesses, so no timing leak)
    is_admin = bool(
        settings.ADMIN_SECRET and user_in.admin_secret
        and secrets.compare_digest(user_in.admin_secret.encode(), settings.ADMIN_SECRET.encode())
    )
        
    new_user = User(
        email=user_in.email,
        full_name=user_in.full_name,
        hashed_password=hashed_pw,
        is_admin=is_admin
    )
    
    # 4. Save to the BOOKSTORE database
    db.add(new_user)
    try:
        await db.commit()
        await db.refresh(new_user)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail="Database error during registration")
    
    return new_user


@router.post("/login", response_model=Token)
async def login(form_data: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = Depends(get_db)):
    """Login user and return JWT token"""
    # 1. Look for the user by email
    result = await db.execute(select(User).where(User.email == form_data.username))
    user = result.scalars().first()
    
    # 2. Verify user exists and password is correct
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    # 3. Create the JWT Token
    access_token = create_access_token(data={"sub": str(user.id)})
    
    # 4. Return the token
    return {"access_token": access_token, "token_type": "bearer"}


@router.get("/me", response_model=UserResponse)
async def read_users_me(current_user: User = Depends(get_current_user)):
    """Get current user profile"""
    return current_user


@router.put("/me", response_model=UserResponse)
async def update_profile(
    user_update: UserUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Update user profile"""
    if user_update.full_name:
        current_user.full_name = user_update.full_name
    
    if user_update.email:
        # Check if email is already taken by someone else
        result = await db.execute(select(User).where(User.email == user_update.email))
        other = result.scalars().first()
        if other and other.id != current_user.id:
            raise HTTPException(status_code=400, detail="Email already in use")
        current_user.email = user_update.email

    await db.commit()
    await db.refresh(current_user)
    return current_user
