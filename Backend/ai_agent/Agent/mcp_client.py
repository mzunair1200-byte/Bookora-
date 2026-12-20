from typing import Optional
from contextlib import asynccontextmanager

from fastmcp import Client


class MCPClient:
    def __init__(self):
        self.client: Optional[Client] = None

    @asynccontextmanager
    async def connect_to_server(self):
        # Same MCP protocol, but in memory: a second Python process costs a whole extra copy of
        # the libraries, and serverless hosts aren't built to keep one running.
        from ai_agent.Agent.mcp_server import mcp

        async with Client(mcp) as client:
            self.client = client
            tools = await client.list_tools()

            try:
                yield tools
            finally:
                self.client = None

    async def call_tool(self, tool_name: str, tool_args: dict):
        """Runs a tool on the connected MCP server through the active session."""
        if self.client is None:
            raise RuntimeError("MCPClient is not connected. Use connect_to_server() first.")
        return await self.client.call_tool(tool_name, tool_args)
