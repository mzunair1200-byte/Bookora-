import os
from pathlib import Path

from dotenv import load_dotenv

AGENT_PKG_DIR = Path(__file__).resolve().parent          # Backend/ai_agent/Agent
AI_AGENT_DIR = AGENT_PKG_DIR.parent                       # Backend/ai_agent
BACKEND_DIR = AI_AGENT_DIR.parent                         # Backend

load_dotenv(BACKEND_DIR / ".env")


def _required_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"Missing required environment variable '{name}'. "
            f"Copy {BACKEND_DIR / '.env.example'} to {BACKEND_DIR / '.env'} and fill it in."
        )
    return value


# --- API keys ---
GROQ_API_KEY = _required_env("GROQ_API_KEY")
TAVILY_API_KEY = _required_env("TAVILY_API_KEY")

# --- LLM settings ---
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
# Groq counts limits per model, so a second model keeps Sage answering when the first is used up
GROQ_FALLBACK_MODEL = os.getenv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b")
GROQ_TEMPERATURE = float(os.getenv("GROQ_TEMPERATURE", "0.5"))
GROQ_MAX_TOKENS = int(os.getenv("GROQ_MAX_TOKENS", "2048"))

# --- Retrieval settings ---
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
FAISS_INDEX_DIR = Path(os.getenv("FAISS_INDEX_DIR", str(AI_AGENT_DIR / "faiss_index")))
VECTOR_SEARCH_K = int(os.getenv("VECTOR_SEARCH_K", "3"))
WEB_SEARCH_MAX_RESULTS = int(os.getenv("WEB_SEARCH_MAX_RESULTS", "5"))

# --- Persistence: fixed absolute paths, independent of process working directory ---
CHAT_HISTORY_DIR = Path(os.getenv("CHAT_HISTORY_DIR", str(BACKEND_DIR / "chat_history")))
CHAT_HISTORY_DB_PATH = CHAT_HISTORY_DIR / "chat_memory.db"

# Serverless hosts have no disk that survives, so there chat history goes into the app's Postgres.
CHAT_HISTORY_POSTGRES_URL = (
    os.getenv("DATABASE_URL", "").replace("postgresql+asyncpg://", "postgresql://")
    if os.getenv("VERCEL") or os.getenv("CHAT_HISTORY_BACKEND") == "postgres" else None
)

# --- Tool names: must match the @mcp.tool() function names in mcp_server.py.
# Referenced by name (not list position) so dispatch never depends on tool
# registration order.
TOOL_VECTOR_SEARCH = "vector_search"
TOOL_WEB_SEARCH = "web_search"
