from __future__ import annotations

from functools import lru_cache
from typing import Iterable

from openai import OpenAI

from app.config import get_settings
from app.models import ChatMessage, TokenUsage


@lru_cache(maxsize=1)
def get_client() -> OpenAI:
    settings = get_settings()
    return OpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key)


def _extract_usage(raw_usage: object | None) -> TokenUsage:
    prompt_tokens = getattr(raw_usage, "prompt_tokens", 0) if raw_usage else 0
    completion_tokens = getattr(raw_usage, "completion_tokens", 0) if raw_usage else 0
    total_tokens = getattr(raw_usage, "total_tokens", 0) if raw_usage else 0
    return TokenUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
    )


def _message_dicts(messages: Iterable[ChatMessage]) -> list[dict[str, object]]:
    return [message.model_dump(mode="json") for message in messages]


def chat_completion(messages: Iterable[ChatMessage]) -> tuple[str, TokenUsage, str | None, str | None]:
    settings = get_settings()
    client = get_client()

    response = client.chat.completions.create(
        model=settings.llm_model,
        messages=_message_dicts(messages),
    )

    choice = response.choices[0]
    assistant_content = choice.message.content or ""
    usage = _extract_usage(response.usage)
    return assistant_content, usage, choice.finish_reason, response.model


def chat_completion_stream(messages: Iterable[ChatMessage]):
    settings = get_settings()
    client = get_client()

    return client.chat.completions.create(
        model=settings.llm_model,
        messages=_message_dicts(messages),
        stream=True,
        stream_options={"include_usage": True},
    )
