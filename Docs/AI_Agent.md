# AI Agent

The AI tutor is a [LangGraph](https://langchain-ai.github.io/langgraph/) state
machine that answers student questions conversationally, routing to either a
local vector search over reference textbooks or a live web search when
needed, backed by Groq's `llama-3.3-70b-versatile`. It runs inside the
Backend FastAPI process and is exposed to clients over the `/ws/chat`
WebSocket (see [Backend.md](./Backend.md#websocketpy--wschat)).

## Tech stack

- **LangGraph** for the agent's control flow (a small typed state graph)
- **LangChain** + **langchain-groq** for the LLM calls and structured output
- **Groq** (`llama-3.3-70b-versatile`) as the LLM
- **MCP** (Model Context Protocol) via **FastMCP**, both for the tool server
  (`mcp.server.fastmcp.FastMCP`) and the client (`fastmcp.Client`) — the
  agent process talks to a separate MCP subprocess over stdio
- **FAISS** + `sentence-transformers/all-MiniLM-L6-v2` (via
  `langchain-huggingface`) for vector search over textbook content
- **Tavily** for general web search
- **AsyncSqliteSaver** (`langgraph-checkpoint-sqlite`) for per-conversation
  persistence

## Project layout

```
Backend/ai_agent/
├── main.py                  # standalone CLI harness (astream loop over stdin)
├── faiss_index/               # prebuilt vector index (index.faiss, index.pkl)
└── Agent/
    ├── config.py               # single source of truth for env-driven settings
    ├── schemas.py                # Agent_state, TutorResponse, RouterDecision
    ├── graph_setup.py             # builds the LangGraph StateGraph
    ├── tutor_agent.py               # LLM_tutor_agent: prompts + Groq calls
    ├── mcp_client.py                 # MCPClient: wraps fastmcp.Client
    └── mcp_server.py                  # MCP tool server: vector_search, web_search
```

## Architecture

```mermaid
flowchart LR
    START([START]) --> Planner
    Planner -- search needed --> mcp_server[mcp_server\n(tool call)]
    Planner -- casual chat --> generate
    mcp_server --> generate
    generate --> END([END])
```

- **`Planner`** (`graph_setup.py`) — asks the LLM (via `plan_tools_use`,
  structured output `RouterDecision`) to classify the query: casual chat vs.
  a question needing `vector_search` and/or `web_search`.
- **`mcp_server`** (graph node, not to be confused with the MCP server
  process) — if the planner flagged a search, calls the matching MCP tool by
  **name** (`config.TOOL_VECTOR_SEARCH` / `config.TOOL_WEB_SEARCH`) through
  `LLM_tutor_agent.execute_tool`, and stores the retrieved text in state.
- **`generate`** — asks the LLM again (structured output `TutorResponse`) to
  produce the tutor's reply, grounded in any retrieved `doc` text and the
  full conversation history.

### State (`schemas.py: Agent_state`)

| Field | Type | Purpose |
|---|---|---|
| `message` | `list` (LangGraph `add_messages` reducer) | Full chat history, persisted via the checkpointer |
| `query` | `str` | The current turn's user input |
| `doc` | `list[str]` | Retrieved context from the last tool call |
| `search` / `web_search` / `vector_search` | `bool` | Planner's routing decision for this turn |

### Structured outputs (`schemas.py`)

- **`RouterDecision`** — `search`, `web_search`, `vector_search` booleans, used
  by the planner.
- **`TutorResponse`** — `thought_process`, `educational_response`,
  `suggested_follow_ups`, `improvements`. The websocket layer forwards these
  fields directly to the client (see [protocol](#websocket-protocol) below).

## The MCP tool server (`mcp_server.py`)

A separate process (`fastmcp.server.fastmcp.FastMCP`), spawned over stdio by
`mcp_client.py` via `fastmcp.client.transports.PythonStdioTransport`. It
exposes two tools:

- **`vector_search(query)`** — embeds the query with the configured
  HuggingFace model and retrieves the top-`k` chunks from the local FAISS
  index (built from three reference books: *Learning React*, *Full Stack
  FastAPI/React/MongoDB*, and an NLP text).
- **`web_search(query)`** — queries Tavily and returns formatted
  title/content/URL blocks.

Because it runs as a standalone subprocess (not imported as part of the
`ai_agent` package), it resolves its own paths and loads `Backend/.env`
independently rather than importing `config.py` — see the comment at the top
of the file.

## Configuration

Centralized in `Backend/ai_agent/Agent/config.py`, sourced from
`Backend/.env` (copy `Backend/.env.example`). The app fails fast with a clear
error if a required key is missing.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GROQ_API_KEY` | yes | — | Groq LLM auth |
| `TAVILY_API_KEY` | yes | — | Tavily web search auth |
| `GROQ_MODEL` | no | `llama-3.3-70b-versatile` | Chat model |
| `GROQ_TEMPERATURE` | no | `0.5` | Sampling temperature |
| `GROQ_MAX_TOKENS` | no | `2048` | Response token cap |
| `EMBEDDING_MODEL` | no | `sentence-transformers/all-MiniLM-L6-v2` | HuggingFace embedding model |
| `FAISS_INDEX_DIR` | no | `Backend/ai_agent/faiss_index` | Vector index location |
| `VECTOR_SEARCH_K` | no | `3` | Chunks returned per vector search |
| `WEB_SEARCH_MAX_RESULTS` | no | `5` | Results returned per web search |
| `CHAT_HISTORY_DIR` | no | `Backend/chat_history` | Directory for the checkpoint DB |
| `MCP_SERVER_LOG_PATH` | no | `Backend/ai_agent/mcp_server.log` | MCP subprocess stderr log |

All paths are resolved relative to `config.py`'s own file location, not the
process's working directory — this matters because the agent is started from
different CWDs depending on entry point (`ai_agent/main.py` vs. the FastAPI
app run from `Backend/`).

## Persistence

Each conversation is keyed by a `thread_id` and checkpointed to SQLite
(`AsyncSqliteSaver`) at `Backend/chat_history/chat_memory.db`, so a
conversation resumes exactly where it left off across reconnects if the same
`thread_id` is reused. The graph is recompiled with a fresh checkpointer
connection per WebSocket connection (`websocket.py`); the underlying DB file
is shared across all connections/threads.

## WebSocket protocol

Client connects to `ws://<host>/ws/chat?thread_id=<optional>`. If omitted, the
server generates one (`session_<8 hex chars>`) and returns it. Messages sent
by the server are JSON with a `type` field:

| `type` | When | Key fields |
|---|---|---|
| `connection_established` | Immediately on connect | `thread_id` |
| `status` | After the `Planner` node runs, and again if a tool call runs | `node`, `message`, `metadata` (search flags) |
| `response` | After the `generate` node runs | `thought_process`, `educational_response`, `suggested_follow_ups`, `improvements` |

The client sends plain text (the user's message) per turn — no envelope.

## One turn, end to end

1. Client sends raw text over the socket.
2. Server wraps it as `{"query": ..., "message": [HumanMessage(...)]}` and
   streams the graph via `app.astream(..., stream_mode="updates")`.
3. `Planner` runs → a `status` message goes out describing the plan (e.g.
   "Searching academic textbook reference corpus...").
4. If needed, `mcp_server` node calls the matching MCP tool by name and stores
   the result text in `doc`; another `status` message is sent.
5. `generate` runs, grounding its structured `TutorResponse` in `doc` +
   history; the parsed fields are sent as a `response` message.
6. State is checkpointed under the connection's `thread_id`.

## Recent hardening

The following used to be hardcoded/fragile and have been fixed:

- The FAISS index path pointed at a different, unrelated project directory
  (vector search was silently broken); it's now derived from `config.py` and
  verified to exist at startup.
- Tool dispatch used to index into the MCP tool list (`formatted_tools[0]`,
  `formatted_tools[1]`), which would silently swap `vector_search`/
  `web_search` if the server ever changed registration order. It now
  dispatches by tool name.
- The chat-history SQLite path was CWD-relative, so running the CLI harness
  vs. the FastAPI app produced two divergent database files. It's now a
  single fixed path.
- `mcp_client.py` was hand-rolled `StdioServerParameters` + `ClientSession`
  plumbing; it's now built on `fastmcp.Client`, which also gives tool calls an
  explicit `is_error` flag instead of relying on truthy `content`.

## Known limitations (not yet addressed)

- **No auth on `/ws/chat`** and `thread_id` is client-supplied and
  unauthenticated — anyone can open the socket (burning Groq/Tavily quota)
  and, by guessing/reusing a `thread_id`, read or continue someone else's
  conversation.
- **`LLM_tutor_agent`/`MCPClient` are process-wide singletons** (`graph_setup.py`
  module level) — all WebSocket connections share one MCP subprocess session,
  so concurrent tool calls from different users are not isolated.
- **No error handling around LLM/tool failures** — a Groq timeout, malformed
  structured output, or MCP tool error propagates up to the WebSocket's
  top-level `except Exception`, which just drops the connection.
- **Unbounded conversation history** is passed into every `generate` prompt
  with no windowing/summarization, so long sessions grow token usage and cost
  without bound.
- **Planner has no access to conversation history**, only the current turn's
  query, so context-dependent follow-ups can misroute.
