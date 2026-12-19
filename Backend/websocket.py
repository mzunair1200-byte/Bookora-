import json
import uuid
import asyncio
import aiosqlite
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from typing import List, Optional
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langchain_core.messages import HumanMessage

from ai_agent.Agent.graph_setup import graph
from ai_agent.Agent import config as agent_config

router = APIRouter()

class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def send_json_message(self, data: dict, websocket: WebSocket):
        await websocket.send_json(data)

manager = ConnectionManager()

@router.websocket("/ws/chat")
async def websocket_endpoint(websocket: WebSocket, thread_id: Optional[str] = Query(None)):
    await manager.connect(websocket)
    
    # Generate unique ID if none is supplied by frontend (enables state recovery on disconnect)
    actual_thread_id = thread_id or f"session_{uuid.uuid4().hex[:8]}"
    config = {"configurable": {"thread_id": actual_thread_id}}
    
    # Send configuration receipt to frontend
    await manager.send_json_message({
        "type": "connection_established",
        "thread_id": actual_thread_id,
        "message": f"Connected to AI Tutor. Session initialized: {actual_thread_id}"
    }, websocket)
    
    try:
        agent_config.CHAT_HISTORY_DIR.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(str(agent_config.CHAT_HISTORY_DB_PATH)) as conn:
            checkpointer = AsyncSqliteSaver(conn)
            await checkpointer.setup()
            
            # Recompile graph with the active checkpointer
            app = graph.compile(checkpointer=checkpointer)
            
            while True:
                user_query = await websocket.receive_text()
                
                if not user_query.strip():
                    continue

                # 1. FIX: Send the HumanMessage explicitly to append it in database checkpoints
                inputs = {
                    "query": user_query,
                    "message": [HumanMessage(content=user_query)]
                }

                # 2. Premium UX: Send initial status update immediately
                await manager.send_json_message({
                    "type": "status",
                    "node": "Planner",
                    "message": "Analyzing query and mapping educational plan..."
                }, websocket)

                # 3. Stream state graph execution steps
                async for output in app.astream(inputs, config=config, stream_mode="updates"):
                    for node_name, state_update in output.items():
                        
                        if node_name == "Planner":
                            search_needed = state_update.get("search", False)
                            web_search = state_update.get("web_search", False)
                            vector_search = state_update.get("vector_search", False)
                            
                            status_msg = "Planning completed."
                            if search_needed:
                                if web_search and vector_search:
                                    status_msg = "Searching database textbooks & general web..."
                                elif web_search:
                                    status_msg = "Searching technical web documentation..."
                                elif vector_search:
                                    status_msg = "Searching academic textbook reference corpus..."
                            else:
                                status_msg = "Casual dialog recognized. Formulating response..."
                                
                            await manager.send_json_message({
                                "type": "status",
                                "node": "Planner",
                                "message": status_msg,
                                "metadata": {
                                    "search": search_needed,
                                    "web_search": web_search,
                                    "vector_search": vector_search
                                }
                            }, websocket)
                            
                        elif node_name == "mcp_server":
                            await manager.send_json_message({
                                "type": "status",
                                "node": "mcp_server",
                                "message": "Extracting rich context from local reference database..."
                            }, websocket)

                        elif node_name == "generate":
                            message = state_update.get("message", [])
                            if message:
                                last_message = message[-1].content 
                                try:
                                    # Deconstruct the Agent structured response
                                    data = json.loads(last_message)
                                    
                                    await manager.send_json_message({
                                        "type": "response",
                                        "node": "generate",
                                        "thought_process": data.get("thought_process", ""),
                                        "educational_response": data.get("educational_response", ""),
                                        "suggested_follow_ups": data.get("suggested_follow_ups", []),
                                        "improvements": data.get("improvements", [])
                                    }, websocket)
                                    
                                except json.JSONDecodeError:
                                    # Graceful fallback for unstructured raw string outputs
                                    await manager.send_json_message({
                                        "type": "response",
                                        "node": "generate",
                                        "educational_response": last_message
                                    }, websocket)

    except WebSocketDisconnect:
        manager.disconnect(websocket)
        print(f"Client session {actual_thread_id} disconnected normally.")
    except Exception as e:
        manager.disconnect(websocket)
        import traceback
        traceback.print_exc()
        print(f"Connection session {actual_thread_id} dropped with error: {e}")