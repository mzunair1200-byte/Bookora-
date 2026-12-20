"""Chat WebSocket: auth handshake, per-user thread isolation, history replay, error handling.

The real tutor graph needs Groq/Tavily keys and a FAISS index, so we swap in a tiny
fake graph (and a no-op checkpointer) before importing websocket.py.
"""
import asyncio
import json
import sys
import types

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from groq import RateLimitError
from langchain_core.messages import AIMessage
from sqlalchemy import update
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.pool import NullPool
from starlette.websockets import WebSocketDisconnect

from api.core.config import settings
from api.db.base import Base
from api.models.user import User
from api.db.session import get_db
from api.auth import router as auth_router


# ------------------------------------------------------------------ fake agent
class FakeState:
    def __init__(self, values):
        self.values = values


class FakeApp:
    store = {}          # thread_id -> list of messages (shared, like the real sqlite checkpointer)
    fail_next = False
    error = None        # raised by the next turn instead of the generic failure

    async def aget_state(self, config):
        return FakeState({"message": list(self.store.get(config["configurable"]["thread_id"], []))})

    async def astream(self, inputs, config, stream_mode):
        if FakeApp.fail_next:
            FakeApp.fail_next = False
            error, FakeApp.error = FakeApp.error, None
            raise error or RuntimeError("groq timeout")
        tid = config["configurable"]["thread_id"]
        yield {"Planner": {"search": False, "web_search": False, "vector_search": False}}
        reply = AIMessage(content=json.dumps({
            "thought_process": "t", "educational_response": f"echo: {inputs['query']}",
            "suggested_follow_ups": ["What next?"], "improvements": [],
        }))
        self.store.setdefault(tid, []).extend(inputs["message"] + [reply])
        yield {"generate": {"message": [reply]}}


class FakeGraph:
    def compile(self, checkpointer=None):
        return FakeApp()


class FakeSaver:
    def __init__(self, conn):
        pass

    async def setup(self):
        pass


@pytest.fixture
def ws_client(tmp_path, monkeypatch):
    # Stub heavy modules before websocket.py is imported
    gs = types.ModuleType("ai_agent.Agent.graph_setup"); gs.graph = FakeGraph()
    cfg = types.ModuleType("ai_agent.Agent.config")
    cfg.CHAT_HISTORY_DIR = tmp_path; cfg.CHAT_HISTORY_DB_PATH = tmp_path / "chat.db"
    cfg.CHAT_HISTORY_POSTGRES_URL = None
    saver = types.ModuleType("langgraph.checkpoint.sqlite.aio"); saver.AsyncSqliteSaver = FakeSaver
    for name, mod in {"ai_agent.Agent.graph_setup": gs, "ai_agent.Agent.config": cfg,
                      "langgraph.checkpoint.sqlite.aio": saver}.items():
        monkeypatch.setitem(sys.modules, name, mod)
    for parent in ("langgraph", "langgraph.checkpoint", "langgraph.checkpoint.sqlite"):
        if parent not in sys.modules:
            monkeypatch.setitem(sys.modules, parent, types.ModuleType(parent))
    monkeypatch.delitem(sys.modules, "websocket", raising=False)
    import websocket as ws_module

    # File DB + NullPool: TestClient runs the app in its own event loop
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'api.db'}", poolclass=NullPool)

    async def create():
        async with engine.begin() as c:
            await c.run_sync(Base.metadata.create_all)
    asyncio.run(create())
    Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    monkeypatch.setattr(ws_module, "AsyncSessionLocal", Session)

    async def override_get_db():
        async with Session() as s:
            yield s

    app = FastAPI()
    app.include_router(auth_router)
    app.include_router(ws_module.router)
    app.dependency_overrides[get_db] = override_get_db
    FakeApp.store = {}
    with TestClient(app) as c:
        yield c


def token_for(client, email):
    client.post("/auth/register", json={"email": email, "password": "password123"})
    return client.post("/auth/login", data={"username": email, "password": "password123"}).json()["access_token"]


def ask(ws, text):
    """Send a message and collect events until the response/error arrives."""
    ws.send_text(text)
    events = []
    while True:
        e = ws.receive_json()
        events.append(e)
        if e["type"] in ("response", "error"):
            return events


# ------------------------------------------------------------------ tests
def test_rejects_missing_or_bad_token(ws_client):
    for first_msg in ('{"type":"auth","token":"garbage"}', "hello", '{"type":"auth"}'):
        with ws_client.websocket_connect("/ws/chat") as ws:
            ws.send_text(first_msg)
            with pytest.raises(WebSocketDisconnect) as exc:
                ws.receive_json()
            assert exc.value.code == 4401


def test_chat_roundtrip_with_follow_ups(ws_client):
    tok = token_for(ws_client, "a@x.com")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": tok}))
        hello = ws.receive_json()
        assert hello["type"] == "connection_established" and hello["history"] == []
        events = ask(ws, "what is a closure?")
        assert events[0]["type"] == "status"
        assert events[-1]["educational_response"] == "echo: what is a closure?"
        assert events[-1]["suggested_follow_ups"] == ["What next?"]


def test_reconnect_restores_history(ws_client):
    tok = token_for(ws_client, "a@x.com")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": tok}))
        tid = ws.receive_json()["thread_id"]
        ask(ws, "first question")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": tok, "thread_id": tid}))
        hello = ws.receive_json()
        assert hello["thread_id"] == tid
        assert hello["history"] == [
            {"role": "user", "text": "first question"},
            {"role": "ai", "text": "echo: first question"},
        ]


def test_other_user_cannot_read_thread(ws_client):
    alice, bob = token_for(ws_client, "alice@x.com"), token_for(ws_client, "bob@x.com")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": alice, "thread_id": "shared"}))
        ws.receive_json()
        ask(ws, "alice's secret")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": bob, "thread_id": "shared"}))
        assert ws.receive_json()["history"] == []  # same client id, different namespaced thread


def test_bad_thread_id_is_replaced(ws_client):
    tok = token_for(ws_client, "a@x.com")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": tok, "thread_id": "../../etc:passwd"}))
        assert ws.receive_json()["thread_id"].startswith("session_")


def test_agent_error_keeps_socket_alive_and_long_message_rejected(ws_client):
    tok = token_for(ws_client, "a@x.com")
    with ws_client.websocket_connect("/ws/chat") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": tok}))
        ws.receive_json()
        assert ask(ws, "x" * 2001)[-1]["type"] == "error"
        FakeApp.fail_next = True
        assert ask(ws, "this one fails")[-1]["type"] == "error"
        assert ask(ws, "still alive?")[-1]["educational_response"] == "echo: still alive?"


def _connect(ws, token):
    ws.send_text(json.dumps({"type": "auth", "token": token}))
    ws.receive_json()


def test_llm_rate_limit_has_a_clear_message(ws_client):
    limit = RateLimitError("429", response=httpx.Response(429, request=httpx.Request("POST", "http://x")), body=None)
    with ws_client.websocket_connect("/ws/chat") as ws:
        _connect(ws, token_for(ws_client, "a@x.com"))
        FakeApp.fail_next, FakeApp.error = True, limit
        assert ask(ws, "hi")[-1]["message"] == "Developer limit reached. Please try again in a few minutes."


def test_daily_limit_counts_only_answered_questions(ws_client, monkeypatch):
    monkeypatch.setattr(settings, "CHAT_DAILY_LIMIT", 2)
    tok = token_for(ws_client, "a@x.com")
    with ws_client.websocket_connect("/ws/chat") as ws:
        _connect(ws, tok)
        assert ask(ws, "one")[-1]["type"] == "response"
        FakeApp.fail_next = True
        assert ask(ws, "fails")[-1]["type"] == "error"  # not counted
        assert ask(ws, "two")[-1]["type"] == "response"
        assert ws.receive_json()["type"] == "locked"  # sent right after the last answer
        ws.send_text("three")
        assert ws.receive_json()["type"] == "locked"  # refused without reaching the tutor
    with ws_client.websocket_connect("/ws/chat") as ws:  # reconnecting doesn't unlock it
        ws.send_text(json.dumps({"type": "auth", "token": tok}))
        assert ws.receive_json()["locked_until"]


def test_developer_has_no_daily_limit(ws_client, monkeypatch):
    import websocket as ws_module
    monkeypatch.setattr(settings, "CHAT_DAILY_LIMIT", 1)  # a normal user would lock at once
    tok = token_for(ws_client, "dev@x.com")

    async def promote():
        async with ws_module.AsyncSessionLocal() as db:
            await db.execute(update(User).values(is_developer=True))
            await db.commit()
    asyncio.run(promote())

    with ws_client.websocket_connect("/ws/chat") as ws:
        _connect(ws, tok)
        assert [ask(ws, q)[-1]["type"] for q in ("one", "two", "three")] == ["response"] * 3

