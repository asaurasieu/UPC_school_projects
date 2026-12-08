# EASY-CHATGPT Instructions 

- Backend: FastAPI, Python 3.12, `openai` package. Acts as a proxy; the browser never calls the LLM.
- Config from env vars only (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL, PORT). Nothing hardcoded.
- FastAPI also serves the frontend (static files) → one container, port 6661.
- Frontend: vanilla HTML/CSS/JS only. Markdown via marked + DOMPurify from CDN.
- Endpoints: POST /api/chat (full answer), later POST /api/chat/stream (SSE).
- Conversation state kept in the browser; full messages array sent each turn.
- Context panel: shows the exact messages array sent + prompt/completion/total tokens per turn.
- Versions: v1 baseline → v2 streaming → v3 vision (image upload as base64 image_url).
- Run with `docker compose up --build`; server binds 0.0.0.0:6661.