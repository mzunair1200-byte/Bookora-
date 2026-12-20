"""Give (or take away) admin rights from the command line.

    python make_admin.py you@example.com            # make an existing user an admin
    python make_admin.py you@example.com --developer # admin who can also manage admins
    python make_admin.py you@example.com --revoke   # make them a normal user again
    python make_admin.py --list                     # show who is an admin

Run it from the Backend folder (it reads DATABASE_URL from Backend/.env).
With Docker:  docker compose exec backend python make_admin.py you@example.com
The user must have registered in the app first.
"""
import argparse
import asyncio
import sys

from sqlalchemy import select

import api.db.base  # noqa: F401  (loads every model in the right order)
from api.db.session import AsyncSessionLocal, engine
from api.models.user import User


async def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("email", nargs="?", help="email of a registered user")
    ap.add_argument("--revoke", action="store_true", help="remove admin rights instead")
    ap.add_argument("--developer", action="store_true", help="also allow managing who is an admin")
    ap.add_argument("--list", action="store_true", help="list current admins")
    args = ap.parse_args()
    if not args.list and not args.email:
        ap.error("give an email, or --list")

    try:
        async with AsyncSessionLocal() as db:
            if args.list:
                admins = (await db.execute(select(User).where(User.is_admin.is_(True)).order_by(User.id))).scalars().all()
                for u in admins:
                    print(f"{u.id:>4}  {u.email}  {u.full_name or ''}{'  (developer)' if u.is_developer else ''}")
                if not admins:
                    print("No admins yet.")
                return 0

            user = (await db.execute(select(User).where(User.email == args.email.strip().lower()))).scalars().first()
            if user is None:  # emails are stored as typed, so try the exact spelling too
                user = (await db.execute(select(User).where(User.email == args.email.strip()))).scalars().first()
            if user is None:
                print(f"No user with email {args.email}. Register in the app first, then run this again.")
                return 1

            user.is_admin = not args.revoke
            if args.developer or args.revoke:
                user.is_developer = not args.revoke
            await db.commit()
            print(f"{user.email} is {'now an admin' if user.is_admin else 'no longer an admin'}. "
                  "They need to log out and back in to see the change.")
            return 0
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
