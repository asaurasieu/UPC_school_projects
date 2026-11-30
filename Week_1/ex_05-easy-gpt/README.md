# EASY-CHATGPT

Easy-GPT is a small FastAPI chat proxy with a vanilla HTML/CSS/JS frontend.
The browser sends messages to FastAPI, and FastAPI forwards them to the LLM
provider. The same container also serves the frontend.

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

## Run

```bash
docker compose up --build
```

Then open:

```text
http://localhost:6661
```

## Week-05 modes

- **Stream off**: uses `POST /api/chat` and shows the final answer when it is ready.
- **Stream on**: uses `POST /api/chat/stream` and shows the answer as SSE chunks arrive.

## Vision version

The vision version adds image upload support. Messages can include an image
attachment, which is sent to the LLM as an `image_url` content part.
