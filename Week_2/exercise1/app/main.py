from __future__ import annotations

import json
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.assistants import build_chat_messages, get_assistant_or_404, router as assistants_router
from app.config import get_settings
from app.llm import chat_completion, chat_completion_stream
from app.models import ChatMessage, ChatRequest, ChatResponse


BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="EASY-ASSISTANT")
app.include_router(assistants_router)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def _sse(event: str, data: object) -> str:
    payload = json.dumps(data, ensure_ascii=False)
    lines = [f"event: {event}"]
    for line in payload.splitlines() or [""]:
        lines.append(f"data: {line}")
    return "\n".join(lines) + "\n\n"


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/chat", response_model=ChatResponse)
def api_chat(payload: ChatRequest) -> ChatResponse:
    assistant = get_assistant_or_404(payload.assistant_id)
    sent_messages = build_chat_messages(assistant, payload.messages)

    try:
        assistant_content, usage, finish_reason, model = chat_completion(sent_messages)
    except Exception as exc:  # pragma: no cover - surface upstream errors cleanly
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return ChatResponse(
        assistant_message=ChatMessage(role="assistant", content=assistant_content),
        sent_messages=sent_messages,
        usage=usage,
        finish_reason=finish_reason,
        model=model,
    )


@app.post("/api/chat/stream")
def api_chat_stream(payload: ChatRequest) -> StreamingResponse:
    assistant = get_assistant_or_404(payload.assistant_id)
    sent_messages = build_chat_messages(assistant, payload.messages)
    sent_dump = [message.model_dump(mode="json") for message in sent_messages]

    try:
        stream = chat_completion_stream(sent_messages)
    except Exception as exc:  # pragma: no cover - surface upstream errors cleanly
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    def event_stream():
        assistant_parts: list[str] = []
        usage: dict[str, int] | None = None
        finish_reason: str | None = None
        model: str | None = None

        try:
            yield _sse("meta", {"sent_messages": sent_dump})

            for chunk in stream:
                model = getattr(chunk, "model", None) or model

                raw_usage = getattr(chunk, "usage", None)
                if raw_usage is not None:
                    usage = {
                        "prompt_tokens": getattr(raw_usage, "prompt_tokens", 0),
                        "completion_tokens": getattr(raw_usage, "completion_tokens", 0),
                        "total_tokens": getattr(raw_usage, "total_tokens", 0),
                    }

                for choice in getattr(chunk, "choices", []) or []:
                    finish_reason = choice.finish_reason or finish_reason
                    delta = getattr(choice.delta, "content", None) or ""
                    if delta:
                        assistant_parts.append(delta)
                        yield _sse("chunk", {"delta": delta})

            yield _sse(
                "done",
                {
                    "assistant_message": {
                        "role": "assistant",
                        "content": "".join(assistant_parts),
                    },
                    "sent_messages": sent_dump,
                    "usage": usage,
                    "finish_reason": finish_reason,
                    "model": model,
                },
            )
        except Exception as exc:  # pragma: no cover - surface upstream errors cleanly
            yield _sse("error", {"detail": str(exc)})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if __name__ == "__main__":
    import uvicorn

    settings = get_settings()
    uvicorn.run("app.main:app", host="0.0.0.0", port=settings.port, reload=False)
