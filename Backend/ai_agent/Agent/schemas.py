from pydantic import BaseModel, Field
from typing import TypedDict, Annotated, List
from langgraph.graph.message import add_messages

class TutorResponse(BaseModel):
    thought_process: str = Field(description="Step-by-step reasoning on whether this is a greeting or a technical query.")
    educational_response: str = Field(description="Your direct, warm message to the student using markdown.")
    suggested_follow_ups: list[str] = Field(description="Specific questions to test understanding or guide to the next concept.")
    improvements: list[str] = Field(description="Questions asking for feedback on the explanation.")

class RouterDecision(BaseModel):
    search: bool = Field(description="Set to true if either web_search or vector_search is true. Otherwise false.")
    web_search: bool = Field(description="True if the query needs general web knowledge, documentation, or recent tech info.")
    vector_search: bool = Field(description="True ONLY if the query specifically targets React, FastAPI, MongoDB, or NLP textbook concepts.")

class Agent_state(TypedDict): 
    # This allows for updating/deleting messages via IDs
    message: Annotated[list, add_messages] 
    doc: List[str]
    query: str
    search: bool
    web_search: bool
    vector_search: bool