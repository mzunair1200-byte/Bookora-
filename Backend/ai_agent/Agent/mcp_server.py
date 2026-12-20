"""The tutor's two tools, served over MCP (in memory, see mcp_client.py)."""
import asyncio

from mcp.server.fastmcp import FastMCP
from langchain_community.vectorstores import FAISS
from tavily import TavilyClient

from ai_agent.Agent import config
from ai_agent.Agent.embeddings import MiniLMEmbeddings

mcp = FastMCP("Tutor", log_level="ERROR")

if not config.FAISS_INDEX_DIR.exists():
    raise RuntimeError(
        f"FAISS index not found at '{config.FAISS_INDEX_DIR}'. Build it first, or set "
        "FAISS_INDEX_DIR to point at an existing index."
    )

database = FAISS.load_local(
    str(config.FAISS_INDEX_DIR),
    MiniLMEmbeddings(config.EMBEDDING_MODEL),
    allow_dangerous_deserialization=True,
)

tavily = TavilyClient(api_key=config.TAVILY_API_KEY)
retriever = database.as_retriever(search_kwargs={"k": config.VECTOR_SEARCH_K})


@mcp.tool()
async def vector_search(query: str):
    """Vector search over the FAISS index built from the tutor's reference textbooks."""
    # off the event loop: this now shares a process with the web server
    docs = await asyncio.to_thread(retriever.invoke, query)
    return [doc.page_content for doc in docs]


@mcp.tool()
async def web_search(query: str):
    """Search the web for current information."""
    response = await asyncio.to_thread(tavily.search, query=query, max_results=config.WEB_SEARCH_MAX_RESULTS)
    results = response.get("results", [])

    formatted_results = [
        f"Title: {res['title']}\nContent: {res['content']}\nURL: {res['url']}\n"
        for res in results
    ]

    return "\n---\n".join(formatted_results) if formatted_results else "No results found."
