# Bookora: project guide for Claude

Bookstore + AI tutor. FastAPI backend, React Native (Expo) frontend, LangGraph tutor agent
that talks to tools over MCP. Read this first so you don't have to re-explore the repo.

## Layout

```
Backend/
  main.py                FastAPI app; lifespan creates tables + starts the MCP tool client
  websocket.py           /ws/chat: streams tutor graph updates (status -> response) as JSON
  api/
    auth.py              /auth/register, /login, /me (GET, PUT)
    books.py             /books (public list/search/detail; admin-only create + /export/raw)
    order.py             /orders/cart (GET/POST, PATCH+DELETE /cart/{book_id}), /checkout, /history ("pending" order == the cart)
    core/                config.py (pydantic Settings), security.py (bcrypt, JWT), dependences.py (get_current_user/admin)
    db/                  async SQLAlchemy engine/session (session.py), Base (base.py)
    models/ schemas/     SQLAlchemy models / pydantic schemas (User, Book, Order, OrderItem)
  ai_agent/
    Agent/graph_setup.py LangGraph: Planner -> (mcp_server ->) generate
    Agent/tutor_agent.py Groq LLM calls: plan_tools_use (router) + generate_response (structured TutorResponse)
    Agent/mcp_server.py  FastMCP stdio server, tools: vector_search (FAISS), web_search (Tavily)
    Agent/mcp_client.py  spawns the MCP server as a subprocess
    Agent/config.py      env vars (needs GROQ_API_KEY + TAVILY_API_KEY at import time)
    faiss_index/         prebuilt index of the reference textbooks (committed, needed at runtime)
  tests/                 pytest suite (see below)
Frontend/                Expo app: src/screens, src/api (axios client), src/context (Auth, Cart), src/navigation
Docs/                    longer write-ups (Backend.md, Frontend.md, AI_Agent.md)
docker-compose.yml       postgres + backend + frontend(nginx)
```

## Commands

```bash
# Backend (from Backend/). Needs Backend/.env, copy .env.example and fill it in.
uvicorn main:app --reload
python -m pytest -q                 # API tests, no Groq/Tavily keys or Postgres needed (in-memory SQLite)

# Frontend (from Frontend/)
npm install && npx expo start --web

# Everything
docker compose up --build           # API on :8000, web on :3000, postgres on :5444
```

## How things work (the non-obvious bits)

- **Cart (frontend):** `CartContext` holds the server's cart (`{items, item_count, total_price}`); every action
  (`add`, `setQuantity`, `remove`) stores the fresh cart the API returns. It reloads on login and clears on logout.
  `HomeScreen` badge = `cartCount`. All `/orders/cart*` endpoints return the same shape.

- **Auth:** JWT whose `sub` is the **user id** (not email, so changing email keeps the session).
  Admin accounts are created by passing `admin_secret` to `/auth/register`.
- **Cart = an Order with `status="pending"`.** Checkout flips it to `completed`, deducts stock, and
  locks the book rows (`with_for_update`) so two buyers can't oversell the last copy.
- **Async SQLAlchemy gotcha:** never return an ORM object whose relationship wasn't eagerly loaded.
  Use `_load_order()` in `api/order.py` (selectinload) before returning, otherwise you get
  `MissingGreenlet` while FastAPI serializes the response.
- **Tutor flow:** WebSocket receives text -> `Planner` decides web/vector/no search -> `mcp_server`
  node calls the tool -> `generate` returns a JSON string (`thought_process`, `educational_response`,
  `suggested_follow_ups`, `improvements`). Chat memory is an `AsyncSqliteSaver` DB keyed by `thread_id`.
- `main.py` imports the agent, so it needs the Groq/Tavily keys and the FAISS index. Tests avoid this by
  building a small app from the routers only (`tests/conftest.py`).

## Conventions

- Validation lives in the pydantic schemas (e.g. `quantity` 1..20, `price > 0`, password 8..72 chars).
- Comment the *why*, keep code simple and readable.
- Add/adjust a test in `Backend/tests/` for every backend behavior change.
- Frontend has no test runner yet. To check a screen in a browser: bundle it with esbuild + `react-native-web`
  (alias `react-native`, stub `expo-*`, define `global`), run the real API on SQLite, drive it with Playwright.
- **Never commit** `.env`, `chat_history/`, or API keys (all gitignored; rotate any key that leaks).
- Git author is **Muhammad Zunair**. Do not add Claude co-author or attribution lines to commits.
- Work on a feature branch; don't push straight to `main`.

## Known gaps / roadmap

- `/ws/chat` is unauthenticated and trusts a client `thread_id`; frontend doesn't send one on reconnect.
- Planner only sees the current query (no history); when both search flags are set only web search runs;
  `vector_search` only uses the first returned chunk; prompt history grows unbounded.
- Tutor isn't connected to the catalog yet (idea: a `search_catalog` MCP tool + recommend/buy from chat).
- Frontend API URL is hardcoded in `Frontend/src/api/client.js` (move to `EXPO_PUBLIC_API_URL`).
- Frontend ignores `suggested_follow_ups` from the tutor.
- Hardcoded DB password in compose files, `allow_origins=["*"]`, `echo=True` SQL logging, no Alembic migrations.
- Python version: `pyproject.toml` says >=3.14, the Dockerfile uses 3.12 with `requirements.txt`.
