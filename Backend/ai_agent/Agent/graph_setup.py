import json
from langchain.messages import AIMessage
from langgraph.graph import StateGraph, START, END
from contextlib import asynccontextmanager
from ai_agent.Agent.schemas import Agent_state
from ai_agent.Agent.tutor_agent import LLM_tutor_agent
from ai_agent.Agent import config

server_path = str(config.MCP_SERVER_SCRIPT_PATH)

llm = LLM_tutor_agent(config.GROQ_API_KEY)

# Wrapped the await call in a function to be executed in main.py
@asynccontextmanager

async def init_llm_tools():
    async with llm.setup_tools(server_path):
        yield

def user_input(state:Agent_state)-> Agent_state:
    # This is a placeholder for how you might capture user input in a real application
    # For example, you could read from the console, a web form, etc.
    user_query = input("Please enter your question: ")
    return {"query": user_query}

def planner(state: Agent_state) -> dict: 
    user_query = state.get("query", "")
    
    decision_dict = llm.plan_tools_use(user_query)
    
    return {
        "search": decision_dict.get("search", False), 
        "web_search": decision_dict.get("web_search", False), 
        "vector_search": decision_dict.get("vector_search", False)
    }

def generate_response_node(state: Agent_state) -> Agent_state:
    
    chat_history = state["message"]
    
  
    context_text = "\n\n".join(state.get("doc", []))
    

    response = llm.generate_response(
        query=state["query"],
        message=chat_history,
        doc=context_text
    )
    
   
    return {"message": [AIMessage(content=response)]}
    
async def mcp_server(state: Agent_state) -> dict:
    user_query = state.get("query", "")
    retrieved_text = ""

    if state.get("web_search"):
        print("🌐 Executing Web Search...")
        result = await llm.execute_tool(
            tool_name=config.TOOL_WEB_SEARCH,
            tool_args={"query": user_query}
        )

        if result and not result.is_error and result.content:
            retrieved_text = result.content[0].text
        else:
            retrieved_text = "No web results found."

    elif state.get("vector_search"):
        print("📚 Executing Vector Search...")
        result = await llm.execute_tool(
            tool_name=config.TOOL_VECTOR_SEARCH,
            tool_args={"query": user_query}
        )

        if result and not result.is_error and result.content:
            retrieved_text = result.content[0].text
        else:
            retrieved_text = "No book results found."

    return {
        "doc": [retrieved_text],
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