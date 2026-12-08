from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app import store
from app.models import ChatMessage


router = APIRouter(prefix="/api/assistants", tags=["assistants"])

REQUIRED_PLACEHOLDERS = ("{context}", "{user_input}")

# The whole document is injected into every request, so keep uploads sane.
MAX_DOCUMENT_CHARS = 200_000


class AssistantInfo(BaseModel):
    id: str
    name: str
    system_prompt: str
    prompt_template: str
    document_filename: str
    document_chars: int
    created_at: str


def _to_info(record: dict[str, Any]) -> AssistantInfo:
    document = record.get("document", {})
    return AssistantInfo(
        id=record["id"],
        name=record["name"],
        system_prompt=record["system_prompt"],
        prompt_template=record["prompt_template"],
        document_filename=document.get("filename", ""),
        document_chars=len(document.get("content", "")),
        created_at=record["created_at"],
    )


@router.get("", response_model=list[AssistantInfo])
def api_list_assistants() -> list[AssistantInfo]:
    return [_to_info(record) for record in store.list_assistants()]


@router.post("", response_model=AssistantInfo, status_code=201)
async def api_create_assistant(
    name: str = Form(...),
    system_prompt: str = Form(""),
    prompt_template: str = Form(...),
    file: UploadFile = File(...),
) -> AssistantInfo:
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(status_code=422, detail="Assistant name must not be empty.")

    missing = [placeholder for placeholder in REQUIRED_PLACEHOLDERS if placeholder not in prompt_template]
    if missing:
        raise HTTPException(
            status_code=422,
            detail=f"Prompt template is missing required placeholder(s): {', '.join(missing)}.",
        )

    filename = (file.filename or "").strip()
    if not filename.lower().endswith(".txt"):
        raise HTTPException(status_code=422, detail="Only .txt document uploads are accepted.")

    raw = await file.read()
    try:
        # utf-8-sig transparently strips a leading BOM from Windows-notepad files.
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=422,
            detail="Document must be plain UTF-8 text (.txt).",
        ) from exc

    if not content.strip():
        raise HTTPException(status_code=422, detail="Uploaded .txt document is empty.")
    if len(content) > MAX_DOCUMENT_CHARS:
        raise HTTPException(
            status_code=422,
            detail=f"Document too large: {len(content)} characters (limit {MAX_DOCUMENT_CHARS}).",
        )

    record = {
        "id": uuid.uuid4().hex,
        "name": clean_name,
        "system_prompt": system_prompt.strip(),
        "prompt_template": prompt_template,
        "document": {"filename": filename, "content": content},
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    store.create_assistant(record)
    return _to_info(record)


@router.delete("/{assistant_id}", status_code=204)
def api_delete_assistant(assistant_id: str) -> None:
    if not store.delete_assistant(assistant_id):
        raise HTTPException(status_code=404, detail="Assistant not found.")


def get_assistant_or_404(assistant_id: str) -> dict[str, Any]:
    record = store.get_assistant(assistant_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Assistant not found.")
    return record


def build_chat_messages(assistant: dict[str, Any], history: list[ChatMessage]) -> list[ChatMessage]:
    """Assemble the exact messages array sent to the model.

    The assistant's system prompt leads, earlier turns stay plain, and the
    newest user message is replaced by the filled prompt template with the
    whole document in {context}.
    """
    if history[-1].role != "user":
        raise HTTPException(status_code=422, detail="The last message must be from the user.")
    if not history[-1].content.strip():
        raise HTTPException(status_code=422, detail="The user message must not be empty.")

    document_content = assistant.get("document", {}).get("content", "")
    # str.replace, not str.format: documents and user input may contain braces.
    filled = (
        assistant["prompt_template"]
        .replace("{context}", document_content)
        .replace("{user_input}", history[-1].content)
    )

    sent: list[ChatMessage] = []
    if assistant.get("system_prompt"):
        sent.append(ChatMessage(role="system", content=assistant["system_prompt"]))
    sent.extend(message for message in history[:-1] if message.role in ("user", "assistant"))
    sent.append(ChatMessage(role="user", content=filled))
    return sent
