# Bookora: project guide for Claude

Bookstore + AI tutor. FastAPI backend, React Native (Expo) frontend, LangGraph tutor agent
that talks to tools over MCP. Read this first so you don't have to re-explore the repo.

## Layout

```
Backend/
  make_admin.py          CLI: `python make_admin.py you@example.com [--developer|--revoke]`, `--list`
  main.py                FastAPI app; lifespan creates tables + starts the MCP tool client
  websocket.py           /ws/chat: auth handshake, then streams tutor graph updates (status -> response/error)
  api/
    auth.py              /auth/register, /login, /me (GET, PUT)
    books.py             /books (public list/search/detail; admin-only create, PATCH, DELETE, covers/backfill, /export/raw)
    admin.py             /admin/stats, /admin/orders, /admin/users, PATCH /admin/users/{id} (role) — all admin-only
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
- **Admins:** `is_admin` is read from the DB on every request, so promoting/demoting works with the user's
  existing token (the app's `user` object updates on next app load). `is_developer` is the one role above admin:
  only a developer can call `PATCH /admin/users/{id}`, and a developer's own role can't be changed there. It is
  granted only from the server: `python make_admin.py you@example.com --developer` (Docker:
  `docker compose exec backend python make_admin.py …`). Sign-up can never create an admin.
  A developer can't change their own role either (no lock-out). A book that's been ordered can't be deleted (409; set stock 0);
  deleting an unsold one also drops it from pending carts. PATCH refuses blanking title/author/price/category/stock.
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
  Each user gets `CHAT_DAILY_LIMIT` (3) answered questions per UTC day (`api/chat_limit.py`; developers exempt).
  After the last one the chat locks: `connection_established.locked_until`, then `{"type":"locked","until"}`.
  A failed Groq call (rate limit, bad format, outage) is retried on `GROQ_FALLBACK_MODEL`; if both are rate limited, the `error` says so.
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
- **Covers:** `books.cover_url` (+ optional `isbn`). On create with no `cover_url`, the API looks one up on
  Open Library (`api/covers.py`, best effort, never raises; `COVER_LOOKUP=false` turns it off, tests do).
  Admin: `PATCH /books/{id}` edits any field, `POST /books/covers/backfill` fills covers for old books.
  `cover_url` must be http(s). Cart items carry `cover_url`/`category`; order items carry `book` (BookSummary).
  Frontend: `BookCover` fades the photo in over the generated cover, which stays as placeholder and as the
  fallback if the image fails. `coverFor(book)` still gives palette/layout; ratio is fixed at 1.5 for photos
  (so the masonry never shifts when images load), varied for generated ones. Ratio drives masonry heights.
- **Schema changes:** no Alembic. `api/db/migrate.py` runs at startup and adds new *nullable* columns to old
  databases (ALTER TABLE ADD COLUMN). Anything bigger needs a real migration tool.
- **Home:** masonry grid (2/3/4 columns by width, items go to the shortest column), photo hero (Blender render),
  debounced search, category pills (from the unfiltered catalog), quick-add "+" on pins, floating Tutor button.
- **Motion: Moti** (Framer-Motion-style API on Reanimated 4; it uses framer-motion internally for
  AnimatePresence). Framer Motion itself is web-only, so don't import it directly in screens.
  Use `transition={spring}` from the theme; stagger lists by index (capped).
- **3D: React Three Fiber** in `components/book3d/`. `fiber.native.js` / `fiber.web.js` pick the right renderer
  (expo-gl on phones, canvas on web); import R3F only via `./fiber`. `Book3D` = Canvas + `BookScene`.
- **Blender model:** export glTF Binary (.glb, +Y up, <2 MB), save as `Frontend/assets/models/book.glb`, set
  `BLENDER_BOOK_MODEL = require('../../../assets/models/book.glb')` in `book3d/model.js`;
  `TINT_MATERIALS` maps Blender material names to the book's cover colours (see 3D book section). `metro.config.js` already bundles .glb.
- **Restyled:** Home, BookCard, BookDetail, Login, Register (shared `AuthLayout`), Cart, Orders, Chat, plus
  themed `Input` and `Button`, and AdminDashboard (stats strip with revenue hero, "Running low", tabs Books / Orders /
  People, book editor = centred modal on wide / bottom sheet on phone, toast after actions; `api/admin.js` + `errorText()`).
- **Shared UI (`components/ui.js`):** `ScreenHeader` (pass `maxWidth` to align with the content column),
  `IconButton` (44pt target), `EmptyState`, `Notice` (inline error/warning), `Skeleton` + `useDelayed(loading, 300)`
  (skeleton only if loading lasts > 300ms). Theme also exports `tabular` (fixed-width digits for prices), `money()`,
  `easeOut` curve. `inkMuted`/`success`/`warning` are tuned to pass 4.5:1 contrast; keep them that way.
- **Cart:** rows with cover, stepper, trash; summary card beside the list from 880px wide, bottom bar on phones.
  Checkout `navigation.replace('OrderHistory', { placed: id })` so Back skips the empty bag.
- **Orders:** expandable receipts; `placed` param shows the success hero (covers fan out, check lands; the one
  choreographed moment in the app, verified frame by frame).
- **Chat:** welcome + 3 starter chips on an empty thread, "thinking" line with a calm pulse, error row with Retry,
  New chat button (drops the saved thread id; server makes a new thread), auto-growing composer
  (Enter sends on web, Shift+Enter = new line).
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
For the Expo web app, capture motion with Playwright's virtual clock (`page.clock.install()`, then
`runFor(1000/60)` + screenshot per frame) and run `scripts/frame-diff.mjs <frames dir>` on the folder.

### Photos (Blender renders)
- `Blender/make_scenes.py` renders two photoreal scenes in Cycles, fully procedural (no downloaded
  textures): `desk` (book stack + mug on walnut, blind-striped window light; Home hero) and `shelf`
  (row of spines; Login/Register panel). `--preview` = quick low-res check, `--only=desk|shelf`.
  ~5 min per scene on 4 CPU cores. Then `python Blender/export_images.py` writes progressive JPEGs at two
  widths to `Frontend/assets/images` and prints each photo's average colour.
- `src/theme/photos.js` lists each photo: sources (small/large), `smallWidth`, `aspect`, `focus` (subject
  point to keep in frame), `tint` (average colour, shown before load).
- `components/Photo.js` = cover-fit image with a focal point (RN has no object-position), picks the large
  file when the drawn image needs more pixels than the small one has, fades in over its tint. Put text on
  it only over a `LinearGradient` scrim.
- Home hero: text left over a horizontal scrim on wide screens, bottom over a vertical scrim on phones.
  The 3D R3F book now lives on BookDetail only (the Blender model, recoloured per book).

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
