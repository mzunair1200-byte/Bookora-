from typing import List
from groq import APIConnectionError, BadRequestError, InternalServerError, RateLimitError
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq

from ai_agent.Agent.mcp_client import MCPClient
from ai_agent.Agent.schemas import TutorResponse, RouterDecision
from ai_agent.Agent import config
from contextlib import asynccontextmanager
class LLM_tutor_agent:
    formatted_tools: List[dict] = []
    def __init__(self, api_key: str):
        # 1. Synchronous Initialization
        def chat(model: str, max_retries: int) -> ChatGroq:
            return ChatGroq(
                api_key=api_key,
                model=model,
                temperature=config.GROQ_TEMPERATURE,
                max_tokens=config.GROQ_MAX_TOKENS,
                max_retries=max_retries,
            )

        # No retries on the main model: when it fails, switch straight to the backup
        self.chat_model = chat(config.GROQ_MODEL, max_retries=0)
        self.fallback_model = chat(config.GROQ_FALLBACK_MODEL, max_retries=1)
        self.structured_llm = self._structured(TutorResponse)
        self.mcp_client = MCPClient() # Initialize your client
        self.model_with_tools = None

    def _structured(self, schema):
        """A model that answers as `schema`, moving to the backup model if the main one fails.

        BadRequestError covers Groq's "tool_use_failed": the model replied in plain text
        instead of the requested format. APIConnectionError includes timeouts.
        """
        return self.chat_model.with_structured_output(schema).with_fallbacks(
            [self.fallback_model.with_structured_output(schema)],
            exceptions_to_handle=(RateLimitError, BadRequestError, InternalServerError, APIConnectionError),
        )

    @asynccontextmanager
    async def setup_tools(self):
        print("Connecting to MCP Server...")
        async with self.mcp_client.connect_to_server() as tools:
            formatted_tools = [
                {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.inputSchema
                }
                for tool in tools
            ]
            
            self.model_with_tools = self.chat_model.bind_tools(formatted_tools)
            self.formatted_tools = formatted_tools 
            print("✅ Tools successfully fetched and bound!")
            
            try:
                yield # The application runs while paused here
            finally:
                print("🔌 Disconnecting from MCP Server safely...")

    def generate_response(self, query: str, history: str, doc: str):
        tutor_prompt = f"""You are an elite, encouraging, and highly interactive Personal AI Tutor, called Sage (the Bookora tutor). Your goal is to build a long-term educational relationship with the student. You adapt to their learning style, encourage them when topics get tough, and explain concepts clearly.

        ### Core Instructions & Intent Routing:
        First, analyze the Student Query and the Conversation History. Determine if the student is engaging in casual conversation (e.g., greetings, asking how you are) OR asking an academic/technical question.

        **IF IT IS A CASUAL GREETING OR CONVERSATION:**
        - Respond warmly and naturally as their personal tutor. 
        - Ask them what they would like to focus on today. 
        - Do NOT say "the document does not contain this." Just be conversational.

        **IF IT IS AN ACADEMIC OR TECHNICAL QUERY:**
        1. **Analyze the Source**: Carefully read the provided Document. Your technical explanations MUST be grounded primarily in this source material.
        2. **Pedagogical Approach**: 
           - Explain concepts clearly, step-by-step.
           - Use analogies to simplify complex software or architectural topics.
           - Use the Socratic method: guide the student to the answer with hints rather than just giving away the solution.
        3. **Handle Missing Information**: If the Document does not contain the answer to the technical query, state clearly that the provided material does not cover this, but offer a brief, general explanation if you know it, and ask if they want to explore it further.

        ---
        ### Input Data:

        **Document:**
        {doc or "(no documents were retrieved for this question)"}

        **Conversation History (most recent last):**
        {history or "(this is the start of the conversation)"}

        **Student Query:**
        {query}"""
        response = self.structured_llm.invoke(tutor_prompt)
        data = response.model_dump_json()
        return data
        
    async def execute_tool(self, tool_name: str, tool_args: dict):
        """
        Actually runs the tool on the MCP server through the active session
        created in setup_tools.
        """
        print(f"🚀 Calling MCP Tool: {tool_name} with {tool_args}")
        return await self.mcp_client.call_tool(tool_name, tool_args)

    def plan_tools_use(self, query: str, history: str = ""):
        # 1. The highly optimized, strict JSON prompt
        structured_planner = self._structured(RouterDecision)
        plan_prompt = """You are the strategic routing brain of an AI Tutor. 
        Your job is to decide if a user query requires external knowledge retrieval.
        
        ### Routing Rules:
        1. GREETINGS & CASUAL CHAT: If the user is just saying hello (e.g., "hi", "hey", "hello", "how are you"), thanking you, or making casual conversation, you MUST NOT use any search tools. Set all flags to false.
        2. VECTOR SEARCH: Set vector_search to true ONLY if the query explicitly relates to concepts from these books:
           - Learning React (Modern Patterns)
           - Full Stack FastAPI, React, and MongoDB
           - Natural Language Processing
        3. WEB SEARCH: Set web_search to true for general programming questions, debugging modern code errors, or technical topics outside the specific textbooks.
        
        4. FOLLOW-UPS: Use the recent conversation to understand short follow-ups ("explain that again",
           "give me an example"). Route them by the topic being discussed, not by the literal words.
           If the tutor can answer from the conversation alone (rephrase, simplify, quiz), set all flags to false.

        Ensure that 'search' is true if either 'web_search' or 'vector_search' is true."""
        decision = structured_planner.invoke([
                SystemMessage(content=plan_prompt),
                HumanMessage(content=(
                    f"Recent conversation:\n{history}\n\n" if history else ""
                ) + f"This is the User Query: {query}")
            ])
            
            # 5. Return it as a clean dictionary to match your graph's state expectations
        return {
                "search": decision.search,
                "web_search": decision.web_search,
                "vector_search": decision.vector_search
            }