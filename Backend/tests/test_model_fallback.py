"""When Groq rate limits the main model, the tutor answers with the backup model."""
import httpx
from groq import RateLimitError
from langchain_core.runnables import RunnableLambda

from ai_agent.Agent import tutor_agent


def test_rate_limit_switches_to_the_backup_model(monkeypatch):
    def limited(_):
        response = httpx.Response(429, request=httpx.Request("POST", "http://x"))
        raise RateLimitError("429", response=response, body=None)

    class FakeChat:
        def __init__(self, model, **kwargs):
            self.backup = model == tutor_agent.config.GROQ_FALLBACK_MODEL

        def with_structured_output(self, schema):
            return RunnableLambda(lambda _: "from backup") if self.backup else RunnableLambda(limited)

    monkeypatch.setattr(tutor_agent, "ChatGroq", FakeChat)
    agent = tutor_agent.LLM_tutor_agent("key")
    assert agent.structured_llm.invoke("hi") == "from backup"
