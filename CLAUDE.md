# Bookora: project guide for Claude

Bookstore + AI tutor. FastAPI backend, React Native (Expo) frontend, LangGraph tutor agent
that talks to tools over MCP. Read this first so you don't have to re-explore the repo.

## Layout

```
Backend/
  main.py                FastAPI app; lifespan creates tables + starts the MCP tool client
  websocket.py           /ws/chat: auth handshake, then streams tutor graph updates (status -> response/error)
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
    Agent/history.py     pure helpers: format_history (last 6 msgs as text), reply_text, tool_text (joins all MCP chunks)
    faiss_index/         prebuilt index of the reference textbooks (committed, needed at runtime)
  tests/                 pytest suite (see below)
Frontend/                Expo app (phone + web from one codebase)
  src/theme/             design tokens (index.js) + generated covers (covers.js)
  src/components/        BookCard (masonry "pin"), BookCover (typographic cover), book3d/ (React Three Fiber)
  src/screens/ api/ context/ navigation/
  assets/models/         drop the Blender book.glb here
Docs/                    longer write-ups (Backend.md, Frontend.md, AI_Agent.md)
docker-compose.yml       postgres + backend + frontend(nginx)
```

## Commands

```bash
# Backend (from Backend/). Needs Backend/.env, copy .env.example and fill it in.
uvicorn main:app --reload
python -m pytest -q                 # API + WebSocket tests; no Groq/Tavily keys or Postgres needed
                                    # (SQLite; the tutor graph is faked in tests/test_websocket.py)

# Frontend (from Frontend/). Copy .env.example to .env and set EXPO_PUBLIC_API_URL
# (your PC's LAN IP for a real phone). Restart expo after changing it.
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
  Planner and generate both get the last 6 messages as plain text (`format_history`), never raw JSON.
  Planner clears `doc` each turn (it's checkpointed, so stale results would leak into later turns).
  Web + vector search run concurrently via `asyncio.gather`; a failing tool yields a note, not a crash.
- **Chat WebSocket protocol** (`Backend/websocket.py`):
  1. client opens `/ws/chat`, first message is `{"type":"auth","token":<JWT>,"thread_id":<saved id or omitted>}`
     (token in a message, not the URL, so it stays out of access logs). Bad token -> close code **4401** (client must not retry).
  2. server replies `{"type":"connection_established","thread_id","history":[{role:"user"|"ai",text}]}`.
  3. then plain-text questions -> `status`* -> `response` (`educational_response`, `suggested_follow_ups`, ...) or `error`.
  Checkpoint thread is `user<id>:<thread_id>`, so users can't read each other's chats. Agent errors send
  `error` and keep the socket open. Messages are capped at 2000 chars.
- **ChatScreen:** saves `thread_id` per user (`chat_thread_<userId>`) so history survives reconnects/restarts,
  auto-reconnects with backoff (1s -> 15s), shows follow-up chips on the latest answer, banner on 4401 -> logout.
- **Frontend config:** `Frontend/src/api/client.js` reads `EXPO_PUBLIC_API_URL` (fallbacks: 10.0.2.2 on Android
  emulator, 127.0.0.1 otherwise). Docker builds bake it in via the `EXPO_PUBLIC_API_URL` build arg
  (`PUBLIC_API_URL` in compose). `src/api/storage.js` = SecureStore on device / localStorage on web.
- `main.py` imports the agent, so it needs the Groq/Tavily keys and the FAISS index. Tests avoid this by
  building a small app from the routers only (`tests/conftest.py`).

## Frontend design system

- **Look:** Pinterest-inspired. Warm paper background, ink text, one vermilion accent, big radii, soft shadows,
  covers carry the color. Use tokens from `src/theme` (`colors`, `radius`, `space`, `type`, `shadow`, `spring`);
  don't hardcode new hex values in screens.
- **Covers:** books have no images; `coverFor(book)` gives a stable palette/layout/aspect ratio from the title.
  `BookCover` draws it. The ratio drives masonry heights.
- **Home:** masonry grid (2/3/4 columns by width, items go to the shortest column), hero with 3D book,
  debounced search, category pills (from the unfiltered catalog), quick-add "+" on pins, floating Tutor button.
- **Motion: Moti** (Framer-Motion-style API on Reanimated 4; it uses framer-motion internally for
  AnimatePresence). Framer Motion itself is web-only, so don't import it directly in screens.
  Use `transition={spring}` from the theme; stagger lists by index (capped).
- **3D: React Three Fiber** in `components/book3d/`. `fiber.native.js` / `fiber.web.js` pick the right renderer
  (expo-gl on phones, canvas on web); import R3F only via `./fiber`. `Book3D` = Canvas + `BookScene`.
- **Blender model:** export glTF Binary (.glb, +Y up, <2 MB), save as `Frontend/assets/models/book.glb`, set
  `BLENDER_BOOK_MODEL = require('../../../assets/models/book.glb')` in `book3d/model.js`;
  `TINT_MATERIALS` maps Blender material names to the book's cover colours (see 3D book section). `metro.config.js` already bundles .glb.
- **Restyled so far:** Home, BookCard, BookDetail, Login, Register (shared `AuthLayout`), plus themed `Input`
  (icon, hint/error, password show/hide) and `Button` (primary/accent/secondary pill, used app-wide).
  Still old indigo layouts: Cart, Chat, OrderHistory, AdminDashboard.
- Register logs the user straight in after creating the account.
- **Check the web build:** `npx expo export -p web` (same as Docker), serve `dist/`, drive with Playwright.
  Headless Chromium needs `--use-gl=angle --use-angle=swiftshader` for WebGL.

### Frontend skill: charles-polish
All frontend/UI work uses the **charles-polish** skill (installed in `.agents/skills/charles-polish`,
symlinked into `.claude/skills/`, pinned in `skills-lock.json`; reinstall with
`npx skills add LemonFace0309/charles-skills --skill charles-polish`).
Follow its loop: render at real size -> score -> name the weakest thing -> fix structure, states,
details, motion -> verify frame by frame. Its capture scripts need
`npm install --prefix .agents/skills/charles-polish/scripts` (Playwright + sharp).

### 3D book (Blender)
- Source: `Blender/make_book.py` builds the hardcover with bpy and exports
  `Frontend/assets/models/book.glb` (~37 KB), `Blender/book.blend`, `Blender/book_preview.png`.
  Rebuild: `pip install bpy` (Python 3.13 venv), then `python Blender/make_book.py`.
- Materials `Cover`, `Ribbon`, `Foil` are recoloured per book (`TINT_MATERIALS` in
  `book3d/model.js`); `Pages` keeps its texture. Metallic materials are softened at load because
  three.js renders full metal black without an environment map.
- Web resolves the asset to a URL (`modelUrl.web.js`); native passes the module id (`modelUrl.js`).
  Load errors fall back to the procedural book (`ModelBoundary`).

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

- Tutor isn't connected to the catalog yet (idea: a `search_catalog` MCP tool + recommend/buy from chat).
- Restored chat history doesn't keep follow-up chips (only text is replayed).
- Hardcoded DB password in compose files, `allow_origins=["*"]`, no Alembic migrations. (SQL logging: `SQL_ECHO=true`.)
- Python version: `pyproject.toml` says >=3.14, the Dockerfile uses 3.12 with `requirements.txt`.
