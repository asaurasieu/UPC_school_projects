# EASY-ASSISTANT

EASY-ASSISTANT is a small FastAPI RAG chat app with a vanilla HTML/CSS/JS
frontend. Users create assistants (name + system prompt + prompt template) and
upload one `.txt` document per assistant. When chatting, the backend fills the
whole document into `{context}` and the user's message into `{user_input}`, and
sends that as the latest user message. Earlier turns stay plain in the history.

## Setup

1. Copy the example env file:

   ```bash
   cp .env.example .env
   ```

2. Fill in these variables in `.env`:

   - `LLM_BASE_URL` — base URL of your OpenAI-compatible LLM API
   - `LLM_API_KEY` — API key/token for that provider
   - `LLM_MODEL` — model name to use
   - `PORT` — server port (`6661`)
   - `DATA_DIR` — where `assistants.json` is stored (`./data` locally;
     the container uses `/data`, a named volume)

## Run

```bash
docker compose up --build
```

Then open:

```text
http://localhost:6661
```

Assistants (including their uploaded documents) are persisted to a single
JSON file on a Docker volume, so they survive `docker compose restart` and
`down`/`up`.

## Chat modes

- **Stream off**: uses `POST /api/chat` and shows the final answer when it is ready.
- **Stream on**: uses `POST /api/chat/stream` and shows the answer as SSE chunks arrive.

Both endpoints take `{assistant_id, messages}` where `messages` is the plain
user/assistant history with the new user message last.

## Context panel

The context panel shows the exact messages array the backend sent to the model —
system prompt, plain history, and the filled template containing the whole
document — plus prompt/completion/total token usage for each turn.

## Rules

- The prompt template must contain both `{context}` and `{user_input}`,
  or creation is rejected with `422`.
- Only `.txt` uploads are accepted.
- Endpoints: `GET/POST /api/assistants`, `DELETE /api/assistants/{id}`,
  `POST /api/chat`, `POST /api/chat/stream`.
