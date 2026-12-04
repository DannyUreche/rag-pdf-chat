# 🚀 RAG PDF Chat – Asynchronous RAG Engine

A containerized, asynchronous Retrieval-Augmented Generation (RAG) application: upload PDFs, they are parsed, chunked and embedded in the background, then you can search them semantically and chat with them. Built with **FastAPI**, **Celery**, **Redis**, **PostgreSQL + pgvector** and **Claude** for answer generation.

## 🏗️ Architecture

```
Browser (static UI at /)  ──►  FastAPI (async)  ──►  PostgreSQL + pgvector
                                   │   ▲                    ▲
                     .delay(doc_id)│   │ query embedding     │ chunks + vectors
                                   ▼   │                    │
                                 Redis ──► Celery worker ───┘
                                           (PyMuPDF → chunking → sentence-transformers)
                                   │
                          Claude API (answer generation, streamed via SSE)
```

* **Async REST API** – FastAPI; uploads return `202 Accepted` immediately.
* **Background ingestion** – Celery workers (Redis broker) extract text per page with PyMuPDF, split it into overlapping chunks that keep their page number, embed them with the multilingual `paraphrase-multilingual-MiniLM-L12-v2` (384-d, runs locally; documents are re-embedded automatically when the model changes) and store them in pgvector. Document status moves `pending → processing → completed | failed`.
* **Vector search** – cosine distance in PostgreSQL with an **HNSW** index; results are always scoped to the authenticated user's documents.
* **Chat** – top-k chunks are passed to the LLM (a free local model via Ollama, or Claude) as numbered excerpts; the answer cites them (`[1]`, `[2]`) and is streamed token by token with Server-Sent Events. Works without an API key too (returns the retrieved excerpts).
* **Auth** – registration + OAuth2 password flow with JWT bearer tokens, bcrypt password hashing.
* **Web UI** – a single-page interface (login, upload, document status, chat with sources) served at `/`.
* **Study mode** – flashcards and a multiple-choice quiz generated from your documents, each linked to its source page.

## 🛠️ Tech Stack

FastAPI · SQLAlchemy 2 (async, `asyncpg`; `psycopg2` in the worker) · Celery + Redis · PostgreSQL 16 + pgvector · PyMuPDF · sentence-transformers · Anthropic Python SDK · Docker Compose · pytest

## 🚀 Quick Start (Docker)

```bash
git clone https://github.com/DannyUreche/rag-pdf-chat.git
cd rag-pdf-chat
cp .env.example .env        # add a GROQ_API_KEY (or ANTHROPIC_API_KEY) and a JWT_SECRET_KEY
docker compose up --build
```

**Choosing the LLM** – the provider is picked from the key you set in `.env`:

* **Groq (recommended)** – hosted, very fast, has a free tier. Create a key at [console.groq.com](https://console.groq.com/keys) and set `GROQ_API_KEY`. Nothing to install.
* **Claude** – set `ANTHROPIC_API_KEY`; defaults to `claude-haiku-5-5` at `low` effort, the fastest option.
* **Any OpenAI-compatible API** (OpenRouter, Together…) – `LLM_PROVIDER=openai` + `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`.
* **Ollama** (free, local, slow on CPU) – install [Ollama](https://ollama.com), run `ollama pull qwen2.5:3b` and set `LLM_PROVIDER=ollama`. The containers reach it at `host.docker.internal:11434`.

Open **http://localhost:8000** for the UI, or **http://localhost:8000/docs** for the interactive API docs. Tables and the `vector` extension are created automatically on startup.

## ☁️ Free deployment (Koyeb + Neon)

The root `Dockerfile` builds a lightweight image for free hosts with 512 MB of RAM:
no PyTorch (embeddings run on the same model, ONNX int8, via `EMBEDDING_BACKEND=lite`),
no Redis/Celery (PDFs are processed inside the API with `INLINE_PROCESSING=true`).
It peaks at ~350 MB while indexing.

1. Create a free Postgres database on [Neon](https://neon.tech) (pgvector is supported) and copy its connection string.
2. On [Koyeb](https://www.koyeb.com): **Create Web Service → GitHub →** this repository, builder **Dockerfile**, instance **Free**, port **8000**.
3. Add the environment variables (as secrets): `DATABASE_URL` (Neon string, used as-is), `GROQ_API_KEY`, `JWT_SECRET_KEY`.
4. Health check path: `/health`.

Local development keeps using `docker compose` (`docker/app.Dockerfile`, with Postgres, Redis and Celery workers).

## 💻 Local development (without Docker for the app)

```bash
docker compose up -d db redis
python -m venv .venv && source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu   # optional: smaller CPU-only torch
pip install -r requirements.txt
uvicorn app.main:app --reload                                        # terminal 1
celery -A app.celery_worker.celery_app worker --loglevel=info        # terminal 2
```

On Windows, start the worker with `--pool=solo`.

## 📡 API

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/users/` | Register (`email`, `password` ≥ 8 chars) |
| `POST` | `/auth/token` | Login (form fields `username`=email, `password`) → JWT |
| `GET` | `/users/me` | Current user |
| `POST` | `/documents/upload` | Upload a PDF (multipart `file`) → `202` + `document_id`, `task_id` |
| `GET` | `/documents` | List your documents with status, pages, chunks |
| `GET` | `/documents/{id}` | Document status |
| `POST` | `/documents/{id}/reprocess` | Re-run ingestion |
| `DELETE` | `/documents/{id}` | Delete document, its chunks and file |
| `POST` | `/search` | Semantic search: `{query, top_k, document_ids?}` |
| `POST` | `/chat` | RAG answer: `{question, top_k, document_ids?, history?}` → `{answer, sources}` |
| `POST` | `/chat/stream` | Same, streamed as SSE events `sources`, `token`…, `done` |
| `POST` | `/study/generate` | Flashcards + multiple-choice quiz from your documents: `{document_ids?, num_cards, num_questions}` |
| `GET` | `/health` | API + database health |

Example:

```bash
curl -X POST localhost:8000/users/ -H 'Content-Type: application/json' -d '{"email":"me@example.com","password":"secret123"}'
TOKEN=$(curl -s -X POST localhost:8000/auth/token -d 'username=me@example.com&password=secret123' | python -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
curl -X POST localhost:8000/documents/upload -H "Authorization: Bearer $TOKEN" -F file=@paper.pdf
curl -X POST localhost:8000/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"question":"What is the main contribution?"}'
```

## ⚙️ Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgresql+asyncpg://rag_user:rag_password@localhost:5432/rag_db` | Async DB URL (worker derives a `psycopg2` URL) |
| `REDIS_URL` | `redis://localhost:6379/0` | Celery broker/backend |
| `JWT_SECRET_KEY` | `change-me-in-production` | **Change it** |
| `LLM_PROVIDER` | `groq` / `anthropic` if that key is set, else `ollama` | `groq`, `openai`, `anthropic` or `ollama` |
| `GROQ_API_KEY` | – | Groq key (free tier) |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | Groq URL / – / `openai/gpt-oss-120b` | Any OpenAI-compatible API |
| `ANTHROPIC_API_KEY` | – | Needed for `LLM_PROVIDER=anthropic` |
| `LLM_MODEL` / `LLM_EFFORT` | `claude-haiku-5-5` / `low` | Claude model and effort level |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` / `OLLAMA_KEEP_ALIVE` | `http://localhost:11434` / `qwen2.5:3b` / `30m` | Local model settings |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` / `TOP_K` | `800` / `150` / `4` | Chunking (characters) and excerpts per answer |
| `EMBEDDING_BACKEND` | `torch` | `onnx` is ~2-3x faster on CPU (needs `pip install "optimum[onnxruntime]"`) |
| `WORKER_CONCURRENCY` | `2` | PDFs processed in parallel; CPU threads are split between them |
| `WARMUP_ON_STARTUP` | `true` | Load the embedding and Ollama models at startup |
| `MAX_UPLOAD_MB` | `50` | Upload size limit |
| `UPLOAD_DIR` | `uploaded_files` | Where PDFs are stored |

## 🧪 Tests

```bash
pip install pytest
pytest
```

Unit tests cover chunking, password hashing/JWT and prompt building. `tests/test_api.py` is an end-to-end test (register → login → upload → ingestion → search → chat → user isolation → delete) that needs a PostgreSQL with pgvector, using the `rag_test` database (override with `DATABASE_URL`); it is skipped if the database is unreachable. Embeddings and Celery are replaced with deterministic, synchronous fakes so it runs fast.

## 📁 Project layout

```
app/
  main.py           FastAPI app, lifespan (DB init), UI route, health
  config.py         settings from environment variables
  models.py         User, Document (status), DocumentChunk (vector + HNSW index)
  chunking.py       PDF text extraction and overlapping chunking
  embeddings.py     lazily loaded sentence-transformers model
  celery_worker.py  ingestion task
  rag.py            vector retrieval + answer generation (Groq/OpenAI-compatible, Claude, Ollama)
  study.py          flashcard and quiz generation
  routers/          auth, users, documents, chat/search, study
  static/index.html web UI
tests/
```

## ⚠️ Limitations

* Scanned PDFs without a text layer are marked `failed` (no OCR).
* Chat history is kept by the client and sent with each request; it is not stored server-side.
