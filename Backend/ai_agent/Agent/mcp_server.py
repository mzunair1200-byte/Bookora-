import os
import sys

# 1. DISABLE PROGRESS BARS (tqdm)
os.environ["TQDM_DISABLE"] = "1"
os.environ["TQDM_MAX_INTERVAL"] = "0"

# 2. SILENCE HUGGINGFACE
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
os.environ["TRANSFORMERS_VERBOSITY"] = "error"

import logging
# 3. REDIRECT LOGS
logging.basicConfig(level=logging.ERROR, stream=sys.stderr)

from pathlib import Path

import dotenv
from mcp.server.fastmcp import FastMCP
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_community.vectorstores import FAISS
from tavily import TavilyClient

# This file is launched as a standalone subprocess (see mcp_client.py), so it
# cannot rely on the `ai_agent` package being importable. Resolve everything
# relative to this file's own location instead.
AGENT_DIR = Path(__file__).resolve().parent.parent  # Backend/ai_agent
BACKEND_DIR = AGENT_DIR.parent                       # Backend

dotenv.load_dotenv(BACKEND_DIR / ".env")

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY")
if not TAVILY_API_KEY:
    raise RuntimeError(
        f"Missing required environment variable 'TAVILY_API_KEY'. "
        f"Copy {BACKEND_DIR / '.env.example'} to {BACKEND_DIR / '.env'} and fill it in."
    )

EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
FAISS_INDEX_DIR = os.getenv("FAISS_INDEX_DIR", str(AGENT_DIR / "faiss_index"))
VECTOR_SEARCH_K = int(os.getenv("VECTOR_SEARCH_K", "3"))
WEB_SEARCH_MAX_RESULTS = int(os.getenv("WEB_SEARCH_MAX_RESULTS", "5"))

mcp = FastMCP("Tutor")

embedding_model = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)

if not Path(FAISS_INDEX_DIR).exists():
    raise RuntimeError(
        f"FAISS index not found at '{FAISS_INDEX_DIR}'. Build it first, or set "
        f"FAISS_INDEX_DIR in {BACKEND_DIR / '.env'} to point at an existing index."
    )

database = FAISS.load_local(
    FAISS_INDEX_DIR,
    embedding_model,
    allow_dangerous_deserialization=True,
)

tavily = TavilyClient(api_key=TAVILY_API_KEY)
retriever = database.as_retriever(search_kwargs={"k": VECTOR_SEARCH_K})


@mcp.tool()
async def vector_search(query: str):
    """Vector search over the FAISS index built from the tutor's reference textbooks."""
    docs = retriever.invoke(query)
    return [doc.page_content for doc in docs]


@mcp.tool()
async def web_search(query: str):
    """Search the web for current information."""
    response = tavily.search(query=query, max_results=WEB_SEARCH_MAX_RESULTS)
    results = response.get("results", [])

    formatted_results = [
        f"Title: {res['title']}\nContent: {res['content']}\nURL: {res['url']}\n"
        for res in results
    ]

    return "\n---\n".join(formatted_results) if formatted_results else "No results found."


if __name__ == "__main__":
    mcp.run()
