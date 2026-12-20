import asyncio
import json
import re
import uuid
from contextlib import asynccontextmanager

import aiosqlite
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from groq import RateLimitError
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from ai_agent.Agent.graph_setup import graph
from ai_agent.Agent import config as agent_config
from ai_agent.Agent.history import reply_text
from api.chat_limit import is_locked, refund_question, resets_at, take_question
from api.core.config import settings
from api.core.dependences import get_user_from_token
from api.db.session import AsyncSessionLocal

router = APIRouter()

AUTH_TIMEOUT_SECONDS = 10
MAX_MESSAGE_CHARS = 2000
WS_UNAUTHORIZED = 4401  # custom close code: bad/missing token, the client should NOT auto-retry
LLM_LIMIT_MESSAGE = "Developer limit reached. Please try again in a few minutes."
THREAD_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _history(messages) -> list[dict]:
    """Turn saved graph messages into [{role, text}] so a reconnecting client can redraw the chat."""
    out = []
    for m in messages:
        if m.type == "human":
            out.append({"role": "user", "text": m.content})
        elif m.type == "ai":
            out.append({"role": "ai", "text": reply_text(m.content)})
    return out


async def _authenticate(websocket: WebSocket):
    """First client message must be {"type": "auth", "token": "...", "thread_id": "..."}.

    The token goes in a message, not the URL, so it never ends up in server/proxy access logs.
    Returns (user, client_thread_id) or (None, None) after closing the socket.
    """
    try:
        raw = await asyncio.wait_for(websocket.receive_text(), timeout=AUTH_TIMEOUT_SECONDS)
        msg = json.loads(raw)
        token = msg["token"] if msg.get("type") == "auth" else None
    except (asyncio.TimeoutError, ValueError, KeyError, TypeError, AttributeError):
        token = None
        msg = {}

    user = None
    if isinstance(token, str) and token:
        async with AsyncSessionLocal() as db:  # short-lived: don't hold a DB connection for the whole chat
            user = await get_user_from_token(token, db)
    if user is None:
        await websocket.close(code=WS_UNAUTHORIZED, reason="Not authenticated")
        return None, None
    return user, msg.get("thread_id")


_postgres_ready = False


@asynccontextmanager
async def _checkpointer():
    """Where the tutor's memory lives: a local SQLite file, or Postgres on hosts without a disk."""
    global _postgres_ready
    url = agent_config.CHAT_HISTORY_POSTGRES_URL
    if not url:
        agent_config.CHAT_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(str(agent_config.CHAT_HISTORY_DB_PATH)) as conn:
            saver = AsyncSqliteSaver(conn)
            await saver.setup()
            yield saver
        return

    # Imported here: only hosted setups need the Postgres driver
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
    from psycopg import AsyncConnection
    from psycopg.rows import dict_row

    # prepare_threshold=None: prepared statements break behind Supabase's connection pooler
    async with await AsyncConnection.connect(url, autocommit=True, prepare_threshold=None,
                                             row_factory=dict_row) as conn:
        saver = AsyncPostgresSaver(conn)
        if not _postgres_ready:
            await saver.setup()
            # Supabase serves public tables over its REST API unless row security is on.
            # The app connects as the owner, so it is unaffected.
            for table in ("checkpoints", "checkpoint_blobs", "checkpoint_writes", "checkpoint_migrations"):
                await conn.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
            _postgres_ready = True
        yield saver


@router.websocket("/ws/chat")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    user, client_thread = await _authenticate(websocket)
    if user is None:
        return

    # Threads are namespaced by user id, so one user can never open another's history
    # by guessing a thread id. The client only ever sees its own part of the id.
    thread_id = client_thread if isinstance(client_thread, str) and THREAD_ID_RE.match(client_thread) \
        else f"session_{uuid.uuid4().hex[:12]}"
    config = {"configurable": {"thread_id": f"user{user.id}:{thread_id}"}}

    try:
        async with _checkpointer() as checkpointer:
            app = graph.compile(checkpointer=checkpointer)

            state = await app.aget_state(config)
            limited = settings.CHAT_DAILY_LIMIT > 0 and not user.is_developer
            locked = False
            if limited:
                async with AsyncSessionLocal() as db:
                    locked = await is_locked(db, user.id, settings.CHAT_DAILY_LIMIT)
            await websocket.send_json({
                "type": "connection_established",
                "locked_until": resets_at() if locked else None,
                "thread_id": thread_id,
                "history": _history((state.values or {}).get("message", [])),
            })

            while True:
                user_query = (await websocket.receive_text()).strip()
                if not user_query:
                    continue
                if len(user_query) > MAX_MESSAGE_CHARS:
                    await websocket.send_json({
                        "type": "error",
                        "message": f"Message too long (max {MAX_MESSAGE_CHARS} characters).",
                    })
                    continue

                if limited:
                    async with AsyncSessionLocal() as db:
                        allowed = await take_question(db, user.id, settings.CHAT_DAILY_LIMIT)
                    if not allowed:
                        await websocket.send_json({"type": "locked", "until": resets_at()})
                        continue

                try:
                    await _run_turn(app, config, user_query, websocket)
                    if limited:
                        async with AsyncSessionLocal() as db:
                            if await is_locked(db, user.id, settings.CHAT_DAILY_LIMIT):
                                await websocket.send_json({"type": "locked", "until": resets_at()})
                except WebSocketDisconnect:
                    raise
                except Exception as e:
                    # An LLM/search failure shouldn't kill the whole chat session
                    print(f"Agent error in thread {thread_id}: {e!r}")
                    if limited:
                        async with AsyncSessionLocal() as db:
                            await refund_question(db, user.id)
                    await websocket.send_json({
                        "type": "error",
                        "message": LLM_LIMIT_MESSAGE if isinstance(e, RateLimitError)
                        else "Sage ran into a problem. Please try again.",
                    })

    except WebSocketDisconnect:
        print(f"Client session {thread_id} disconnected normally.")


async def _run_turn(app, config: dict, user_query: str, websocket: WebSocket):
    """Run one question through the tutor graph, streaming progress to the client."""
    inputs = {"query": user_query, "message": [HumanMessage(content=user_query)]}

    await websocket.send_json({
        "type": "status", "node": "Planner",
        "message": "Reading your question…",
    })

    async for output in app.astream(inputs, config=config, stream_mode="updates"):
        for node_name, state_update in output.items():

            if node_name == "Planner":
                search_needed = state_update.get("search", False)
                web_search = state_update.get("web_search", False)
                vector_search = state_update.get("vector_search", False)

                if not search_needed:
                    status_msg = "Writing a reply…"
                elif web_search and vector_search:
                    status_msg = "Checking the textbooks and the web…"
                elif web_search:
                    status_msg = "Searching the web…"
                elif vector_search:
                    status_msg = "Checking the textbooks…"
                else:
                    status_msg = "Thinking it through…"

                await websocket.send_json({
                    "type": "status", "node": "Planner", "message": status_msg,
                    "metadata": {"search": search_needed, "web_search": web_search, "vector_search": vector_search},
                })

            elif node_name == "mcp_server":
                await websocket.send_json({
                    "type": "status", "node": "mcp_server",
                    "message": "Putting the answer together…",
                })

            elif node_name == "generate":
                messages = state_update.get("message", [])
                if not messages:
                    continue
                last_message = messages[-1].content
                try:
                    data = json.loads(last_message)  # structured tutor response
                    await websocket.send_json({
                        "type": "response", "node": "generate",
                        "thought_process": data.get("thought_process", ""),
                        "educational_response": data.get("educational_response", ""),
                        "suggested_follow_ups": data.get("suggested_follow_ups", []),
                        "improvements": data.get("improvements", []),
                    })
                except json.JSONDecodeError:
                    # Graceful fallback for unstructured raw string outputs
                    await websocket.send_json({
                        "type": "response", "node": "generate",
                        "educational_response": last_message,
                    })
