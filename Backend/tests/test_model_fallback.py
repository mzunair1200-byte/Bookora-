"""When the main Groq model fails, the tutor answers with the backup model."""
import httpx
import pytest
from groq import APIConnectionError, BadRequestError, InternalServerError, RateLimitError
from langchain_core.runnables import RunnableLambda

from ai_agent.Agent import tutor_agent


REQUEST = httpx.Request("POST", "http://x")


def _status_error(cls, code):
    return cls(str(code), response=httpx.Response(code, request=REQUEST), body=None)


@pytest.mark.parametrize("error", [
    _status_error(RateLimitError, 429),
    _status_error(BadRequestError, 400),      # "tool_use_failed"
    _status_error(InternalServerError, 503),
    APIConnectionError(request=REQUEST),
], ids=lambda e: type(e).__name__)
def test_failure_switches_to_the_backup_model(monkeypatch, error):
    def failing(_):
        raise error

    class FakeChat:
        def __init__(self, model, **kwargs):
            self.backup = model == tutor_agent.config.GROQ_FALLBACK_MODEL

        def with_structured_output(self, schema):
            return RunnableLambda(lambda _: "from backup") if self.backup else RunnableLambda(failing)

    monkeypatch.setattr(tutor_agent, "ChatGroq", FakeChat)
    agent = tutor_agent.LLM_tutor_agent("key")
    assert agent.structured_llm.invoke("hi") == "from backup"
