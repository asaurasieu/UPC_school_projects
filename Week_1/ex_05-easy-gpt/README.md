# EASY-CHATGPT

Baseline FastAPI chat proxy + vanilla frontend.

## Setup

1. Copy env vars if needed:

   ```bash
   cp .env.example .env
   ```

2. Install deps:

   ```bash
   pip install -r requirements.txt
   ```

3. Run:

   ```bash
   python -m app.main
   ```

The app serves the frontend at `/` and the chat endpoint at `POST /api/chat`.
