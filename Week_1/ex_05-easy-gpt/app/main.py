from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.llm import chat_completion
from app.models import ChatRequest, ChatResponse, ChatMessage


BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="EASY-CHATGPT")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/chat", response_model=ChatResponse)
def api_chat(payload: ChatRequest) -> ChatResponse:
    try:
        assistant_content, usage, finish_reason, model = chat_completion(payload.messages)
    except Exception as exc:  # pragma: no cover - surface upstream errors cleanly
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return ChatResponse(
        assistant_message=ChatMessage(role="assistant", content=assistant_content),
        usage=usage,
        finish_reason=finish_reason,
        model=model,
    )


if __name__ == "__main__":
    import uvicorn

    settings = get_settings()
    uvicorn.run("app.main:app", host="0.0.0.0", port=settings.port, reload=False)
