"""Small pure helpers for the tutor graph (no LLM / network imports, easy to test).

- reply_text:     the graph stores tutor answers as a JSON string; get the readable part
- format_history: turn saved messages into a short "Student:/Tutor:" transcript for prompts
- tool_text:      flatten an MCP tool result (which may hold several content items) into text
"""
import json

# How many past messages (student + tutor) the prompts see. Keeps prompts small and fast.
HISTORY_MESSAGES = 6


def reply_text(content) -> str:
    """Extract `educational_response` from a stored tutor answer, or return it as-is."""
    if not isinstance(content, str):
        return str(content)
    try:
        data = json.loads(content)
    except ValueError:
        return content
    return data.get("educational_response", content) if isinstance(data, dict) else content


def format_history(messages, current_query: str | None = None, limit: int = HISTORY_MESSAGES) -> str:
    """Last `limit` messages as a plain transcript, excluding the question being answered now.

    The graph appends the new question to the history before the nodes run, so we drop
    that final student message to avoid showing it twice in the prompt.
    """
    msgs = list(messages or [])
    if msgs and current_query is not None and getattr(msgs[-1], "type", None) == "human" \
            and msgs[-1].content == current_query:
        msgs = msgs[:-1]

    lines = []
    for m in msgs[-limit:]:
        if m.type == "human":
            lines.append(f"Student: {m.content}")
        elif m.type == "ai":
            lines.append(f"Tutor: {reply_text(m.content)}")
    return "\n".join(lines)


def tool_text(result) -> str:
    """Join every text item of an MCP CallToolResult.

    A tool returning a list (e.g. vector_search's k chunks) can arrive as several content
    items, or as one item holding a JSON list. Either way we keep all of it, not just [0].
    """
    if result is None or getattr(result, "is_error", False):
        return ""
    texts = [c.text for c in (getattr(result, "content", None) or []) if getattr(c, "text", None)]
    if len(texts) == 1:
        try:
            parsed = json.loads(texts[0])
            if isinstance(parsed, list):
                texts = [str(x) for x in parsed]
        except ValueError:
            pass
    return "\n\n---\n\n".join(t.strip() for t in texts if t.strip())
