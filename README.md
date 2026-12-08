# UPC School — LLMs, RAG & Agents

Hands on projects for working with large language models: from tokens and API calls to chat apps, retrieval-augmented generation (RAG), and agent style assistants.

## Focus

- **LLMs** — tokenization, base vs aligned models, OpenAI compatible APIs (local or cloud)
- **RAG** — grounding model answers in uploaded documents and prompt templates
- **Agents / assistants** — configurable assistants with system prompts, context, and conversation history

## Structure

### Week 1 — Foundations

| Exercise | Topic |
| --- | --- |
| `ex-01-tokenise` | Tokenizers, token counts, multilingual & code inputs |
| `ex-02-base-vs-aligned` | Base vs instruction-aligned model behaviour |
| `ex-04-call-the-llm` | Chat Completions from code / curl (e.g. Ollama) |
| `ex_05-easy-gpt` | FastAPI chat UI proxying an OpenAI-compatible LLM |

### Week 2 — Assistants & RAG

| Exercise | Topic |
| --- | --- |
| `exercise1` | EASY-ASSISTANT: FastAPI RAG chat with custom assistants and `.txt` document context |

Each exercise has its own `README.md` with setup and run instructions.

## Typical stack

Python, FastAPI, OpenAI-compatible clients, Docker / Compose, vanilla HTML/CSS/JS frontends. Local models (e.g. Ollama) or hosted APIs via env config.
