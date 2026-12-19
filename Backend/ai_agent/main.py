import json
import pprint
import asyncio
import aiosqlite
from langchain_core.messages import HumanMessage
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from ai_agent.Agent.graph_setup import graph, init_llm_tools
from ai_agent.Agent import config

async def run_astream_test():

    async with init_llm_tools():

        config.CHAT_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
        conn = await aiosqlite.connect(str(config.CHAT_HISTORY_DB_PATH))
        checkpointer = AsyncSqliteSaver(conn)
        
        await checkpointer.setup()
        
        app = graph.compile(checkpointer=checkpointer)

        run_config = {"configurable": {"thread_id": "user_1"}}
        
        print("Starting async stream... (Type 'exit' to stop)\n")
        
        while True:
            # 1. Ask for input inside the loop
            user_query = input("You: ")
            
            # 2. Add a way to safely exit the loop
            if user_query.lower().strip() in ['exit', 'quit']:
                print("Shutting down...")
                break
                
            # Skip empty inputs
            if not user_query.strip():
                continue
                
            # 3. Pass the new query to the graph inputs
            inputs = {"query": user_query, "message": [HumanMessage(content=user_query)]}

            # 4. Stream the response
            async for output in app.astream(inputs, config=run_config, stream_mode="updates"):
                # pprint.pprint(output)
                for node_name, state_update in output.items():
                    if node_name == "generate":
                        print(f"--- 📍 Just finished running: {node_name} ---")
                        message = state_update.get("message",[])
                        last_message = message[-1].content 
                        data = json.loads(last_message)
                        
                        pprint.pprint(data.get("educational_response"))
                        print("\n")
        
        await conn.close()

if __name__ == "__main__":
    asyncio.run(run_astream_test())