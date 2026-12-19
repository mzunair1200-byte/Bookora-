# Backend

FastAPI service that provides authentication, a book catalog, and an order/cart
system on top of PostgreSQL. It also hosts the AI tutor agent (see
[AI_Agent.md](./AI_Agent.md)) and exposes it over a WebSocket in the same
process.

## Tech stack

- **FastAPI** (async) + **Uvicorn**
- **SQLAlchemy 2.0** (async ORM) + **asyncpg** driver
- **PostgreSQL**
- **JWT** auth via `python-jose`, passwords hashed with `bcrypt`
- **Pydantic v2** / `pydantic-settings` for schemas and config
- Dependency/venv management via **uv** (`pyproject.toml` + `uv.lock`)

## Project layout

```
Backend/
├── main.py                 # FastAPI app, lifespan, router registration
├── websocket.py             # /ws/chat endpoint — bridges to the AI agent graph
├── api/
│   ├── auth.py               # /auth: register, login, me
│   ├── books.py               # /books: catalog CRUD + search
│   ├── order.py                # /orders: cart + checkout + history
│   ├── core/
│   │   ├── config.py            # Settings (reads Backend/.env)
│   │   ├── security.py           # password hashing, JWT creation
│   │   └── dependences.py         # get_current_user / get_current_admin
│   ├── db/
│   │   ├── session.py            # async engine + session factory
│   │   └── base.py                # declarative Base
│   ├── models/                  # SQLAlchemy models: User, Book, Order, OrderItem
│   └── schemas/                 # Pydantic request/response schemas
├── ai_agent/                 # see AI_Agent.md
├── Dockerfile
├── docker-compose.yml         # local Postgres for development
└── requirements.txt / pyproject.toml
```

## Configuration

Settings live in `api/core/config.py` (`pydantic-settings`) and are read from
`Backend/.env` (see `Backend/.env.example` for the full list). Required:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Async Postgres DSN, e.g. `postgresql+asyncpg://user:pass@host:port/db` |
| `SECRET_KEY` | JWT signing secret |
| `ADMIN_SECRET` | Shared secret a registering user can supply to become admin |
| `ALGORITHM` | JWT algorithm (default `HS256`) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime (default 1 day) |

There is no hardcoded fallback for `DATABASE_URL`/`SECRET_KEY`/`ADMIN_SECRET` —
the app fails to start without a `.env`, by design.

## Data model

```
User (users)
  id, full_name, email (unique), hashed_password, is_admin
  └─ orders: 1—N Order

Book (books)
  id, title, author, price, category, stock, description

Order (orders)
  id, user_id → User, total_price, status ("pending" | "completed"), created_at
  └─ items: 1—N OrderItem

OrderItem (order_items)
  id, order_id → Order, book_id → Book, quantity, price (snapshot at purchase time)
```

An `Order` with `status="pending"` acts as the user's cart: `POST /orders/cart`
finds-or-creates it and upserts items; `POST /orders/checkout` re-validates
stock, decrements it, computes the total, and flips status to `completed`.

## API reference

All endpoints are prefixed as shown and documented live at `/docs` (Swagger UI).

### `auth.py` — `/auth`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | none | Create a user. Password is bcrypt-hashed. Supplying a matching `admin_secret` sets `is_admin=True`. |
| POST | `/auth/login` | none | OAuth2 password flow (form body: `username`=email, `password`). Returns a JWT bearer token. |
| GET | `/auth/me` | bearer | Return the current user's profile. |
| PUT | `/auth/me` | bearer | Update `full_name` and/or `email` (checks email uniqueness). |

### `books.py` — `/books`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/books/` | admin | Create a book. |
| GET | `/books/` | none | List books; supports `search` (title/author, case-insensitive), `category`, `skip`/`limit` pagination. |
| GET | `/books/{book_id}` | none | Book detail; 404 if missing. |
| GET | `/books/export/raw` | admin | Hidden from Swagger. Returns `{id, context_string}` per book — the format the AI agent's vector index is built from. |

### `order.py` — `/orders`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/orders/cart` | bearer | Add/increment an item in the caller's pending order; validates stock. |
| POST | `/orders/checkout` | bearer | Finalize the pending order: re-checks stock, deducts it, sets `total_price` and `status="completed"`. |
| GET | `/orders/history` | bearer | List the caller's orders, newest first, with items eager-loaded. |

### `websocket.py` — `/ws/chat`

Streams the AI tutor's LangGraph execution to the client. See
[AI_Agent.md](./AI_Agent.md#websocket-protocol) for the message protocol.
**Note:** unlike every REST endpoint above, this route currently does not
require a bearer token — it accepts an optional client-supplied `thread_id`
query param with no ownership check.

## Auth & security flow

1. `POST /auth/register` hashes the password with `bcrypt` and stores the user.
2. `POST /auth/login` verifies the password and issues a JWT (`sub`=email,
   `exp`=now + `ACCESS_TOKEN_EXPIRE_MINUTES`), signed with `SECRET_KEY`.
3. Protected routes depend on `get_current_user` (`api/core/dependences.py`),
   which decodes the bearer token and loads the `User` row.
4. `get_current_admin` layers an `is_admin` check on top, used by the book
   management and `/books/export/raw` endpoints.

## Running locally

```bash
cd Backend
cp .env.example .env        # fill in DATABASE_URL, SECRET_KEY, ADMIN_SECRET,
                             # GROQ_API_KEY, TAVILY_API_KEY
docker-compose up -d         # starts local Postgres on :5444
uv sync                      # or: pip install -r requirements.txt
uv run uvicorn main:app --reload
```

The app's `lifespan` (in `main.py`) creates tables on startup
(`Base.metadata.create_all`) and initializes the AI agent's MCP tool
connection — the Groq/Tavily keys must be present for the app to boot.

## Known gaps

- CORS is wide open (`allow_origins=["*"]`).
- `/ws/chat` has no authentication (see above) and `thread_id` is not bound to
  a user, so any client can read/continue another session's conversation.
- SQLAlchemy engine runs with `echo=True` (`api/db/session.py`), which is
  noisy for production.
- `AdminDashboardScreen` on the frontend does not yet call any admin CRUD
  endpoints — see [Frontend.md](./Frontend.md#known-gaps).
