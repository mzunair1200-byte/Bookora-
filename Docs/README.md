# Bookora Documentation

Bookora is an AI-powered bookstore: a FastAPI backend serving a Postgres-backed
catalog/auth/orders API plus a LangGraph-driven AI tutor, and a React Native
(Expo) mobile/web frontend.

| Doc | Covers |
|---|---|
| [Backend.md](./Backend.md) | FastAPI app, database models, REST API, auth |
| [Frontend.md](./Frontend.md) | React Native (Expo) app, screens, state, API layer |
| [AI_Agent.md](./AI_Agent.md) | LangGraph tutor agent, MCP tools, WebSocket protocol |

## Repository layout

```
Bookora/
├── Backend/
│   ├── main.py            # FastAPI app entrypoint
│   ├── websocket.py        # /ws/chat endpoint (AI tutor)
│   ├── api/                 # REST API: auth, books, orders
│   └── ai_agent/            # LangGraph agent + MCP tool server
└── Frontend/
    ├── App.js               # Expo app entrypoint
    └── src/                 # screens, navigation, context, api client
```

## Quick start

1. **Backend**: see [Backend.md](./Backend.md#running-locally) — needs Postgres
   and a `Backend/.env` (copy `Backend/.env.example`).
2. **Frontend**: see [Frontend.md](./Frontend.md#running-locally) — needs
   `npm install` and `expo start`.
3. **AI Agent**: runs inside the backend process; see
   [AI_Agent.md](./AI_Agent.md#configuration) for the extra env vars it needs
   (`GROQ_API_KEY`, `TAVILY_API_KEY`).
