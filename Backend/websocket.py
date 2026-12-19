import asyncio
import json
import re
import uuid

import aiosqlite
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from ai_agent.Agent.graph_setup import graph
from ai_agent.Agent import config as agent_config
from api.core.dependences import get_user_from_token
from api.db.session import AsyncSessionLocal

router = APIRouter()

AUTH_TIMEOUT_SECONDS = 10
MAX_MESSAGE_CHARS = 2000
WS_UNAUTHORIZED = 4401  # custom close code: bad/missing token, the client should NOT auto-retry
THREAD_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _reply_text(raw: str) -> str:
    """The graph stores the tutor's answer as a JSON string; pull out the readable part."""
    try:
        return json.loads(raw).get("educational_response", raw)
    except (ValueError, AttributeError):
        return raw


def _history(messages) -> list[dict]:
    """Turn saved graph messages into [{role, text}] so a reconnecting client can redraw the chat."""
    out = []
    for m in messages:
        if m.type == "human":
            out.append({"role": "user", "text": m.content})
        elif m.type == "ai":
            out.append({"role": "ai", "text": _reply_text(m.content)})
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
        agent_config.CHAT_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(str(agent_config.CHAT_HISTORY_DB_PATH)) as conn:
            checkpointer = AsyncSqliteSaver(conn)
            await checkpointer.setup()
            app = graph.compile(checkpointer=checkpointer)

            state = await app.aget_state(config)
            await websocket.send_json({
                "type": "connection_established",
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

                try:
                    await _run_turn(app, config, user_query, websocket)
                except WebSocketDisconnect:
                    raise
                except Exception as e:
                    # An LLM/search failure shouldn't kill the whole chat session
                    print(f"Agent error in thread {thread_id}: {e!r}")
                    await websocket.send_json({
                        "type": "error",
                        "message": "The tutor ran into a problem. Please try again.",
                    })

    except WebSocketDisconnect:
        print(f"Client session {thread_id} disconnected normally.")


async def _run_turn(app, config: dict, user_query: str, websocket: WebSocket):
    """Run one question through the tutor graph, streaming progress to the client."""
    inputs = {"query": user_query, "message": [HumanMessage(content=user_query)]}

    await websocket.send_json({
        "type": "status", "node": "Planner",
        "message": "Analyzing query and mapping educational plan...",
    })

    async for output in app.astream(inputs, config=config, stream_mode="updates"):
        for node_name, state_update in output.items():

            if node_name == "Planner":
                search_needed = state_update.get("search", False)
                web_search = state_update.get("web_search", False)
                vector_search = state_update.get("vector_search", False)

                if not search_needed:
                    status_msg = "Casual dialog recognized. Formulating response..."
                elif web_search and vector_search:
                    status_msg = "Searching database textbooks & general web..."
                elif web_search:
                    status_msg = "Searching technical web documentation..."
                elif vector_search:
                    status_msg = "Searching academic textbook reference corpus..."
                else:
                    status_msg = "Planning completed."

                await websocket.send_json({
                    "type": "status", "node": "Planner", "message": status_msg,
                    "metadata": {"search": search_needed, "web_search": web_search, "vector_search": vector_search},
                })

            elif node_name == "mcp_server":
                await websocket.send_json({
                    "type": "status", "node": "mcp_server",
                    "message": "Extracting rich context from local reference database...",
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
