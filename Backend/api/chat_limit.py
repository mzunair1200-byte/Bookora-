"""Daily cap on tutor questions, so one account can't use up the shared LLM quota."""
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import case, or_, select, update

from api.models.user import User


def today() -> date:
    return datetime.now(timezone.utc).date()


def resets_at() -> str:
    """When today's questions come back (next midnight UTC), for the client to show in local time."""
    return datetime.combine(today() + timedelta(days=1), time(), timezone.utc).isoformat()


async def is_locked(db, user_id: int, limit: int) -> bool:
    used = await db.scalar(select(User.chat_count).where(User.id == user_id, User.chat_day == today()))
    return (used or 0) >= limit


async def take_question(db, user_id: int, limit: int) -> bool:
    """Count one question; False if the user has none left today.

    A single UPDATE, so two open tabs can't both spend the last question.
    """
    day = today()
    result = await db.execute(
        update(User)
        .where(User.id == user_id,
               or_(User.chat_day.is_(None), User.chat_day != day, User.chat_count < limit))
        .values(chat_count=case((User.chat_day == day, User.chat_count + 1), else_=1), chat_day=day)
    )
    await db.commit()
    return result.rowcount == 1


async def refund_question(db, user_id: int) -> None:
    """Give the question back when the tutor failed to answer it."""
    await db.execute(
        update(User)
        .where(User.id == user_id, User.chat_day == today(), User.chat_count > 0)
        .values(chat_count=User.chat_count - 1)
    )
    await db.commit()
