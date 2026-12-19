import asyncio
from langchain.messages import AIMessage
from langgraph.graph import StateGraph, START, END
from contextlib import asynccontextmanager
from ai_agent.Agent.schemas import Agent_state
from ai_agent.Agent.tutor_agent import LLM_tutor_agent
from ai_agent.Agent import config
from ai_agent.Agent.history import format_history, tool_text

server_path = str(config.MCP_SERVER_SCRIPT_PATH)

llm = LLM_tutor_agent(config.GROQ_API_KEY)

# Wrapped the await call in a function to be executed in main.py
@asynccontextmanager

async def init_llm_tools():
    async with llm.setup_tools(server_path):
        yield

def planner(state: Agent_state) -> dict:
    user_query = state.get("query", "")
    # The planner sees recent turns too, so a follow-up like "explain that more simply"
    # is understood as being about the previous topic instead of a brand-new search.
    history = format_history(state.get("message", []), current_query=user_query)

    decision_dict = llm.plan_tools_use(user_query, history)

    return {
        "search": decision_dict.get("search", False),
        "web_search": decision_dict.get("web_search", False),
        "vector_search": decision_dict.get("vector_search", False),
        "doc": [],  # clear the previous turn's search results
    }


def generate_response_node(state: Agent_state) -> Agent_state:
    query = state["query"]
    history = format_history(state.get("message", []), current_query=query)
    context_text = "\n\n".join(d for d in state.get("doc", []) if d)

    response = llm.generate_response(query=query, history=history, doc=context_text)

    return {"message": [AIMessage(content=response)]}


async def _search(tool_name: str, query: str, label: str, empty_msg: str) -> str:
    """Run one MCP search tool; a failing search returns a note instead of crashing the turn."""
    try:
        result = await llm.execute_tool(tool_name=tool_name, tool_args={"query": query})
        text = tool_text(result)
    except Exception as e:
        print(f"{tool_name} failed: {e!r}")
        text = ""
    return f"### {label}\n{text or empty_msg}"


async def mcp_server(state: Agent_state) -> dict:
    user_query = state.get("query", "")

    # Run every search the planner asked for. Both at once when both are needed
    # (previously an elif meant only the web search ever ran in that case).
    tasks = []
    if state.get("vector_search"):
        print("📚 Executing Vector Search...")
        tasks.append(_search(config.TOOL_VECTOR_SEARCH, user_query,
                             "From the reference textbooks", "No textbook results found."))
    if state.get("web_search"):
        print("🌐 Executing Web Search...")
        tasks.append(_search(config.TOOL_WEB_SEARCH, user_query,
                             "From the web", "No web results found."))

    docs = list(await asyncio.gather(*tasks)) if tasks else []

    return {
        "doc": docs,
        "web_search": False,
        "vector_search": False
    }

def decision_search(state:Agent_state)-> Agent_state:
    if state.get("search") == True :
        return True
    else:
        return False

graph = StateGraph(Agent_state)


graph.add_node("Planner", planner)
graph.add_node("generate", generate_response_node)
graph.add_node("mcp_server", mcp_server)
graph.add_edge(START, "Planner")
graph.add_conditional_edges("Planner", decision_search, {True: "mcp_server", False: "generate"})
graph.add_edge("mcp_server", "generate")
graph.add_edge("generate", END)