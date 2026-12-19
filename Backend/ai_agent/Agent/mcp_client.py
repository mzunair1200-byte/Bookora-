from typing import Optional
from contextlib import asynccontextmanager

from fastmcp import Client
from fastmcp.client.transports import PythonStdioTransport

from ai_agent.Agent import config


class MCPClient:
    def __init__(self):
        self.client: Optional[Client] = None

    @asynccontextmanager
    async def connect_to_server(self, server_path: str):
        config.MCP_SERVER_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)

        transport = PythonStdioTransport(
            script_path=server_path,
            log_file=config.MCP_SERVER_LOG_PATH,
        )
        client = Client(transport)

        async with client:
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
