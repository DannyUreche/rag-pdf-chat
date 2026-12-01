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

## 🛠️ Tech Stack

FastAPI · SQLAlchemy 2 (async, `asyncpg`; `psycopg2` in the worker) · Celery + Redis · PostgreSQL 16 + pgvector · PyMuPDF · sentence-transformers · Anthropic Python SDK · Docker Compose · pytest

## 🚀 Quick Start (Docker)

```bash
git clone https://github.com/DannyUreche/rag-pdf-chat.git
cd rag-pdf-chat
cp .env.example .env        # add your ANTHROPIC_API_KEY and a JWT_SECRET_KEY
docker compose up --build
```

**Free, local LLM (default):** install [Ollama](https://ollama.com) on the host and pull the model once:

```bash
ollama pull qwen2.5:3b
```

The containers reach it at `host.docker.internal:11434`. To use Claude instead, set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` in `.env`.

Open **http://localhost:8000** for the UI, or **http://localhost:8000/docs** for the interactive API docs. Tables and the `vector` extension are created automatically on startup.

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
| `LLM_PROVIDER` | `ollama` (or `anthropic` if a key is set) | `ollama` = free local model, `anthropic` = Claude |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `http://localhost:11434` / `qwen2.5:3b` | Local model settings |
| `ANTHROPIC_API_KEY` | – | Needed for `LLM_PROVIDER=anthropic` |
| `LLM_MODEL` / `LLM_EFFORT` | `claude-opus-5-5` / `medium` | Model and effort level |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `1000` / `200` | Chunking (characters) |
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
  rag.py            vector retrieval + Claude answer generation
  routers/          auth, users, documents, chat/search
  static/index.html web UI
tests/
```

## ⚠️ Limitations

* Scanned PDFs without a text layer are marked `failed` (no OCR).
* Chat history is kept by the client and sent with each request; it is not stored server-side.
