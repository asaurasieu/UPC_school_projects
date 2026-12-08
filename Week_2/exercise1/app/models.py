from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    assistant_id: str = Field(min_length=1)
    # Plain conversation history (user/assistant turns only), with the new
    # user input as the last message. The backend fills the assistant's
    # prompt template into that last message.
    messages: list[ChatMessage] = Field(min_length=1)


class TokenUsage(BaseModel):
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int


class ChatResponse(BaseModel):
    assistant_message: ChatMessage
    sent_messages: list[ChatMessage]
    usage: TokenUsage
    finish_reason: str | None = None
    model: str | None = None
