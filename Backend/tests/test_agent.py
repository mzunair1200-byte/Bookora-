"""Tutor graph: routing context, searches, prompt history. The LLM and MCP tools are faked."""
import json
from types import SimpleNamespace

import pytest

pytest.importorskip("langgraph")
pytest.importorskip("langchain_groq")

from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.memory import InMemorySaver

from ai_agent.Agent import graph_setup
from ai_agent.Agent.history import format_history, reply_text, tool_text



def text_result(*texts, is_error=False):
    """Shape of an MCP CallToolResult: .content is a list of items with .text."""
    return SimpleNamespace(is_error=is_error, content=[SimpleNamespace(text=t) for t in texts])


class FakeLLM:
    """Records what the graph sends to the LLM/tools; returns canned plans and answers."""

    def __init__(self, plans):
        self.plans = list(plans)     # one routing decision per turn
        self.plan_calls, self.gen_calls, self.tool_calls = [], [], []
        self.fail_tools = set()

    def plan_tools_use(self, query, history=""):
        self.plan_calls.append({"query": query, "history": history})
        return self.plans.pop(0)

    async def execute_tool(self, tool_name, tool_args):
        self.tool_calls.append(tool_name)
        if tool_name in self.fail_tools:
            raise RuntimeError("tavily down")
        if tool_name == "vector_search":
            return text_result(json.dumps(["chunk one", "chunk two", "chunk three"]))
        return text_result("web result A", "web result B")

    def generate_response(self, query, history, doc):
        self.gen_calls.append({"query": query, "history": history, "doc": doc})
        return json.dumps({"thought_process": "", "educational_response": f"answer to {query}",
                           "suggested_follow_ups": [], "improvements": []})


NO_SEARCH = {"search": False, "web_search": False, "vector_search": False}
BOTH = {"search": True, "web_search": True, "vector_search": True}
WEB = {"search": True, "web_search": True, "vector_search": False}


async def run(fake, monkeypatch, questions):
    monkeypatch.setattr(graph_setup, "llm", fake)
    app = graph_setup.graph.compile(checkpointer=InMemorySaver())
    cfg = {"configurable": {"thread_id": "t1"}}
    for q in questions:
        await app.ainvoke({"query": q, "message": [HumanMessage(content=q)]}, config=cfg)
    return app, cfg


# ------------------------------------------------------------------ helpers
def test_reply_text():
    assert reply_text(json.dumps({"educational_response": "hi"})) == "hi"
    assert reply_text("plain text") == "plain text"
    assert reply_text("[1, 2]") == "[1, 2]"


def test_format_history_drops_current_question_and_limits():
    msgs = []
    for i in range(5):
        msgs += [HumanMessage(content=f"q{i}"), AIMessage(content=json.dumps({"educational_response": f"a{i}"}))]
    msgs.append(HumanMessage(content="now"))
    out = format_history(msgs, current_query="now", limit=4)
    assert out == "Student: q3\nTutor: a3\nStudent: q4\nTutor: a4"


def test_tool_text_keeps_every_chunk():
    assert tool_text(text_result(json.dumps(["a", "b"]))) == "a\n\n---\n\nb"
    assert tool_text(text_result("x", "y")) == "x\n\n---\n\ny"
    assert tool_text(text_result("boom", is_error=True)) == ""
    assert tool_text(None) == ""


# ------------------------------------------------------------------ graph
async def test_planner_sees_previous_turn(monkeypatch):
    fake = FakeLLM([WEB, NO_SEARCH])
    await run(fake, monkeypatch, ["what is a python decorator", "explain that more simply"])
    assert fake.plan_calls[0]["history"] == ""
    follow_up = fake.plan_calls[1]["history"]
    assert "Student: what is a python decorator" in follow_up
    assert "Tutor: answer to what is a python decorator" in follow_up
    assert "explain that more simply" not in follow_up  # current question isn't duplicated


async def test_both_searches_run_and_all_chunks_used(monkeypatch):
    fake = FakeLLM([BOTH])
    await run(fake, monkeypatch, ["react hooks vs vue composition api"])
    assert sorted(fake.tool_calls) == ["vector_search", "web_search"]
    doc = fake.gen_calls[0]["doc"]
    for piece in ("chunk one", "chunk two", "chunk three", "web result A", "web result B"):
        assert piece in doc


async def test_failed_search_still_answers(monkeypatch):
    fake = FakeLLM([BOTH])
    fake.fail_tools = {"web_search"}
    await run(fake, monkeypatch, ["anything"])
    doc = fake.gen_calls[0]["doc"]
    assert "No web results found." in doc and "chunk one" in doc


async def test_old_search_results_not_reused_on_casual_turn(monkeypatch):
    fake = FakeLLM([WEB, NO_SEARCH])
    await run(fake, monkeypatch, ["latest fastapi version", "thanks!"])
    assert "web result A" in fake.gen_calls[0]["doc"]
    assert fake.gen_calls[1]["doc"] == ""  # stale docs from turn 1 were cleared


async def test_prompt_history_is_trimmed_text_not_raw_json(monkeypatch):
    fake = FakeLLM([NO_SEARCH] * 6)
    await run(fake, monkeypatch, [f"question {i}" for i in range(6)])
    history = fake.gen_calls[-1]["history"]
    assert "thought_process" not in history and "{" not in history   # readable text only
    assert history.count("Student:") == 3                            # last 6 messages = 3 turns
    assert "question 2" in history and "question 1" not in history
