<div align="center">

# ✦ Lumen

### Talk to your documents, and see exactly where every answer comes from.

**A full-stack RAG platform:** upload a PDF, ask it anything in any language, and get a streamed answer whose sources open **inside the PDF, on the right page, with the cited passage highlighted**. It also turns your documents into scored tests and PDF reports.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688?logo=fastapi&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Java](https://img.shields.io/badge/Java_25-Spring_Boot_4-6DB33F?logo=springboot&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-pgvector_·_HNSW-4169E1?logo=postgresql&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-Redis-37814A?logo=celery&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![LLM](https://img.shields.io/badge/LLM-Groq_·_Claude_·_OpenAI_·_Ollama-8B5CF6)
![Tests](https://img.shields.io/badge/tests-63_automated-2EA44F)

<img src="docs/screenshots/03-chat-viewer.jpg" alt="A conversation with the cited passage highlighted in the PDF" width="100%">

<sub>The interface is in Romanian; documents and questions can be in any language.</sub>

**[Features](#-features)** · **[Architecture](#%EF%B8%8F-architecture)** · **[Engineering highlights](#-engineering-highlights)** · **[Quality](#-quality-and-testing)** · **[Run it](#-run-it-in-3-commands)** · **[API](#-api)**

</div>

---

## 📊 At a glance

<div align="center">

| 🧩 **3 languages** | 🐳 **5 services** | 🧪 **63 tests** | 🧠 **4 LLM providers** | 🪶 **~350 MB** |
|:---:|:---:|:---:|:---:|:---:|
| Python · TypeScript · Java<br><sub>≈7,000 lines</sub> | API · worker · Postgres · Redis · reports<br><sub>+ optional public tunnel</sub> | pytest · Vitest · JUnit<br><sub>run inside the Docker build</sub> | Groq · Claude · OpenAI-compatible · Ollama<br><sub>one streaming interface</sub> | peak RAM of the "lite" build<br><sub>fits a free 512 MB host</sub> |

</div>

---

## ✨ Features

| | |
|---|---|
| 💬 **Chat with your PDFs** | Ask about one PDF or several. Answers stream in token by token and cite their excerpts as `[1]`, `[2]`. |
| 📍 **Verifiable sources** | Click a citation: the PDF opens on the right page with the exact passage **highlighted in yellow**. The best source is shown first, the rest are one click away. |
| 🌍 **Cross-lingual search** | Multilingual embeddings: ask in English about a Romanian PDF, or the other way round. |
| 🎓 **Study mode** | Generate a test from a PDF (easy / medium / hard, 5–20 questions), answer on flip cards, get a score out of 100, retake it or practise only your mistakes. |
| 📄 **PDF reports** | Download any test as a typeset PDF: questions, right answers, your answers, explanations, source pages and score history. Built by a separate **Java** service. |
| 📁 **Projects** | Group PDFs and conversations by subject, each with its own instructions for the assistant ("answer in English", "explain like I'm new to this"). |
| 💾 **Organised conversations** | Auto-saved, grouped by day and searchable. Pin, rename, archive, mark unread, move to a section; every action has a keyboard shortcut. Export any conversation to Markdown. |
| 🎤 **Voice input** | Speak your question in any language; transcription runs on Whisper. |
| 🌀 **Hologram welcome screen** | Line-art 3D holograms spin above projectors and can be dragged, flicked and skipped, drawn with a hand-written 3D renderer on a 2D canvas. |
| 🔐 **Accounts** | JWT authentication, bcrypt passwords, and every query is scoped to its owner. |

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-landing.jpg" alt="Landing page"><br><sub><b>Landing page</b> with an animated demo</sub></td>
    <td width="50%"><img src="docs/screenshots/02-picker.jpg" alt="Choosing the PDF"><br><sub><b>Choose the PDF</b> the conversation is about</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/04-test-setup.jpg" alt="Test setup"><br><sub><b>New test:</b> PDF, difficulty, number of questions</sub></td>
    <td><img src="docs/screenshots/05-test-card.jpg" alt="A card flipped after a wrong answer"><br><sub><b>Wrong answer:</b> the card flips to the explanation and the page</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/06-test-result.jpg" alt="Test result"><br><sub><b>Score out of 100</b> and the history of attempts</sub></td>
    <td><img src="docs/screenshots/07-test-review.jpg" alt="Wrong answers"><br><sub><b>Review:</b> your answer, the correct one and why</sub></td>
  </tr>
</table>

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U["🌐 Browser<br/>TypeScript SPA"] -- "REST + SSE" --> A["⚡ FastAPI<br/>async"]
    A -- "upload → task" --> R[("Redis")]
    R --> W["⚙️ Celery worker"]
    W -- "PyMuPDF → chunks<br/>→ embeddings" --> P[("PostgreSQL 16<br/>+ pgvector")]
    A -- "HNSW · cosine<br/>scoped to the user" --> P
    A -- "numbered excerpts" --> L["🧠 LLM<br/>Groq / Claude / OpenAI / Ollama"]
    L -- "cited answer,<br/>token by token" --> A
    A -- "audio" --> WH["🎤 Whisper"]
    A -- "test JSON" --> J["☕ Reports service<br/>Java 25 · Spring Boot"]
    J -- "PDF" --> A
```

Three languages, each where it fits best: **Python** for the AI pipeline, **TypeScript** for the interface, **Java** for document layout. The services talk over HTTP on Docker's internal network, and only the API is exposed.

<details open>
<summary><b>Life of a question</b>: from the keyboard to a highlighted passage</summary>

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as FastAPI
    participant P as Postgres + pgvector
    participant L as LLM
    B->>A: POST /chat/stream {question, document_ids, history}
    A->>A: embed the question (multilingual MiniLM, LRU-cached)
    A->>P: top-k chunks by cosine distance (HNSW), owner's documents only
    P-->>A: chunks + page numbers
    A-->>B: SSE "conversation", then "sources"
    A->>L: system prompt + numbered excerpts + history
    loop streaming
        L-->>A: token
        A-->>B: SSE "token"
    end
    A-->>B: SSE "done"
    A->>P: save the exchange to the conversation
    B->>A: click [2] → GET /documents/{id}/pages/{n}/highlights?chunk_id=
    A-->>B: rectangles of the cited passage → drawn in yellow over the page
```

</details>

<details>
<summary><b>Life of a document</b>: asynchronous ingestion</summary>

```mermaid
stateDiagram-v2
    direction LR
    [*] --> pending: POST /documents/upload → 202 Accepted
    pending --> processing: Celery worker picks the task
    processing --> completed: text → overlapping chunks → 384-dim embeddings → pgvector
    processing --> failed: no text layer / corrupt file
    failed --> pending: POST /documents/{id}/reprocess
    completed --> [*]
```

The API never blocks on a PDF: it validates and stores the file, returns `202`, and the browser polls the status while the worker does the heavy lifting.

</details>

---

## 🔬 Engineering highlights

The problems that were actually interesting to solve, and how they were solved.

### 1. Citations you can verify, not just page numbers
The LLM only sees text, but the user wants to *see* the passage. When a citation is clicked, the server takes the cited chunk and PyMuPDF's word boxes for that page, normalises both, and matches **3-word sequences** (single words would light up every "the" on the page). Matching boxes are merged line by line into rectangles, which the browser draws over the rendered page.
<sub>→ `app/pdf_view.py`</sub>

### 2. Retrieval that is fast *and* isolated per user
Chunks live in PostgreSQL with a **pgvector HNSW index** (`m=16`, `ef_construction=64`, cosine ops). The ownership filter and the vector ordering run in the **same SQL query**, so another user's chunk can never reach the prompt, and an end-to-end test checks exactly that. Repeated questions skip the embedding model thanks to an LRU cache.
<sub>→ `app/rag.py`, `app/models.py`</sub>

### 3. Streaming with a typed event protocol
`/chat/stream` speaks Server-Sent Events with four typed events (`conversation`, `sources`, `token`, `done`). The sources reach the browser **before** the first token, so citation chips render while the answer is still being written. The frontend parses them into a TypeScript discriminated union.
<sub>→ `app/routers/chat.py`, `frontend/src/chat.ts`</sub>

### 4. LLM-generated tests you can trust
LLMs are good at writing questions but unreliable at bookkeeping, so the code keeps the bookkeeping:
- excerpts are sampled **evenly across the whole document**, not just the first pages;
- answer options are **shuffled on the server**, and grading and scoring happen on the server too;
- a **second LLM pass proofreads** the language against the source text. A corrected question is accepted only if it still has 4 distinct options **and** every option still sits in its original position (checked with `difflib` similarity), so a "proofread" can never silently move the correct answer. Anything suspicious falls back to the original;
- when the free tier's per-minute token limit is hit, the proofread waits and retries once instead of failing the test.
<sub>→ `app/study.py`, `tests/test_study.py`</sub>

### 5. The same model in 512 MB of RAM
Free hosting tiers give 512 MB, and PyTorch alone is bigger than that. The **lite build** runs the *same* multilingual model exported to **ONNX and quantized to int8**, tokenised with SentencePiece and executed with ONNX Runtime, with no PyTorch at all. Redis and Celery are replaced by in-process ingestion. Indexing peaks at about **350 MB**, while the full build stays unchanged.
<sub>→ `app/embeddings.py` (`LiteEncoder`), root `Dockerfile`</sub>

### 6. A Java microservice, tuned for a small container
PDF reports are rendered by a separate **Spring Boot 4 / Java 25** service with OpenPDF. It embeds DejaVu Sans with `IDENTITY_H` encoding so Romanian letters (ă, ș, ț) render correctly, and keeps each question on one page. It runs in a **384 MB** container, so the JVM is tuned for it: Serial GC, a C1-only JIT and a warm-up render at startup. The first report dropped from **19.7 s to 4.2 s**, and the ones after it take **0.44 s**. The Python API proxies to it and degrades to a clean `503` when it is down.
<sub>→ `reports/`, `app/routers/study.py`</sub>

### 7. One interface, four LLM providers
Groq, any OpenAI-compatible API, Anthropic Claude and local Ollama all sit behind the same `stream_answer` / `complete` functions. The provider is chosen from whichever key is configured, and rate limits (`429`) become a readable message instead of a broken stream.
<sub>→ `app/rag.py`</sub>

### 8. A framework-free, strictly typed frontend
The UI is **strict TypeScript** in small modules (no React, no `@ts-nocheck`), bundled by Vite and served by FastAPI. The hologram welcome screen is a hand-written wireframe 3D engine (projection, rotation, inertia, touch input) drawn on a plain 2D canvas, with no 3D library.
<sub>→ `frontend/src/`</sub>

### 9. Defensive by default
- Uploads are checked by **magic bytes** (`%PDF-`), not just the extension.
- The size limit is enforced **while the upload streams**, giving a `413` without buffering the whole file.
- Files get UUID names on disk.
- Passwords are hashed with bcrypt, and JWT secrets come from the environment.
- The end-to-end suite **skips itself** unless the database name ends in `_test`, so it can never wipe real data.

---

## 🧪 Quality and testing

| Suite | Tests | What it covers |
|---|:---:|---|
| **pytest** | 35 | chunking, JWT and bcrypt, prompt building, PDF highlighting, transcription, test generation (parsing, proofread guards, scoring), and a full end-to-end flow: register → log in → upload → index → search → chat → tests → report → **user isolation** → delete |
| **Vitest** | 20 | safe Markdown rendering (HTML escaped first), picking the best cited source, password strength, Romanian number and date formatting |
| **JUnit** | 8 | PDF content (questions, scores, copyright), Romanian letters, a never-taken test, local dates; REST controller (snake_case JSON → PDF, `422`, health) |
| **tsc --strict** | ✓ | the whole frontend type-checks with no escape hatches |

**The build is the gate.** `npm test` runs inside the app's Dockerfile, and Maven runs the JUnit suite inside the reports Dockerfile, so an image with failing tests cannot be built.

---

## 🚀 Run it in 3 commands

You need **Docker** and a free **[Groq API key](https://console.groq.com/keys)**.

```bash
git clone https://github.com/DannyUreche/rag-pdf-chat.git && cd rag-pdf-chat
cp .env.example .env          # then set GROQ_API_KEY and a long random JWT_SECRET_KEY
docker compose up -d --build
```

Open **http://localhost:8000**, create an account and upload a PDF. The interactive API docs (Swagger) are at **http://localhost:8000/docs**.

<details>
<summary><b>🪟 Step by step on Windows</b> (PowerShell / cmd)</summary>

1. Install and start **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** (the whale icon must be green) and **[Git](https://git-scm.com/download/win)**.
2. Clone the project:
   ```powershell
   git clone https://github.com/DannyUreche/rag-pdf-chat.git
   cd rag-pdf-chat
   ```
3. Create `.env`: `Copy-Item .env.example .env` in PowerShell, or `copy .env.example .env` in cmd.
4. Run `notepad .env`, then fill in `GROQ_API_KEY=` and put a long random string after `JWT_SECRET_KEY=`.
   > ⚠️ `.env` is in `.gitignore` and never reaches GitHub. Never share your key.
5. Run `docker compose up -d --build`. The first build takes a few minutes, because it downloads the images and the embedding model.
6. Run `docker compose ps`. `rag_api`, `rag_worker`, `rag_postgres`, `rag_redis` and `rag_reports` should be *Up (healthy)*.
7. Open **http://localhost:8000**.

| What you want | Command |
|---|---|
| ▶️ Start | `docker compose up -d` |
| ⏹️ Stop | `docker compose stop` |
| 🔄 Rebuild after a change | `docker compose up -d --build` |
| 📜 Server logs | `docker compose logs -f api` |

</details>

<details>
<summary><b>🌍 Share a public link</b> (Cloudflare tunnel, free, no account)</summary>

```powershell
docker compose --profile share up -d tunnel
docker logs rag_tunnel 2>&1 | Select-String trycloudflare     # cmd: | findstr trycloudflare
```

The `https://….trycloudflare.com` address on the last line works from any device, for as long as your machine and Docker are running. Every restart of the tunnel gives a new link. Stop it with `docker compose --profile share stop tunnel`.

</details>

<details>
<summary><b>☁️ Free hosting</b> (512 MB RAM)</summary>

The root `Dockerfile` builds the **lite** image: ONNX int8 embeddings (`EMBEDDING_BACKEND=lite`), in-process ingestion (`INLINE_PROCESSING=true`), and no reports service unless you set `REPORTS_URL`. It runs on any host that builds a `Dockerfile` (for example Azure for Students), with a free pgvector Postgres such as [Neon](https://neon.tech). Set `DATABASE_URL`, `GROQ_API_KEY` and `JWT_SECRET_KEY`, use port `8000`, and use `/health` as the health check.

</details>

---

## 🛠️ Tech stack

| Layer | Technologies |
|---|---|
| **API** | FastAPI, async SQLAlchemy 2 (`asyncpg`), Pydantic, Server-Sent Events |
| **Background jobs** | Celery + Redis (`acks_late`), or in-process for the lite build |
| **Search** | PostgreSQL 16 + pgvector, HNSW index, cosine distance |
| **Embeddings** | `paraphrase-multilingual-MiniLM-L12-v2` (384-dim), via sentence-transformers, or ONNX Runtime int8 + SentencePiece |
| **PDF** | PyMuPDF: text extraction, page rendering, passage location |
| **LLM** | Groq (`openai/gpt-oss-120b`), OpenAI-compatible APIs, Anthropic Claude, Ollama |
| **Voice** | Whisper (`whisper-large-v3-turbo` on Groq) |
| **Reports** | Java 25, Spring Boot 4, OpenPDF, JUnit, Maven |
| **Frontend** | TypeScript (strict), Vite, Vitest + happy-dom; no UI framework |
| **Security** | JWT (OAuth2 password flow), bcrypt, per-user data scoping |
| **Infrastructure** | Docker Compose, health checks, memory limits, Cloudflare tunnel |

## 📡 API

<details>
<summary><b>All endpoints</b> (full schemas at <code>/docs</code>)</summary>

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/users/` | Register (`email`, `password` ≥ 8 characters) |
| `POST` | `/auth/token` | Log in (form: `username` = email, `password`) → JWT |
| `GET` | `/users/me` | Current user |
| `POST` | `/documents/upload` | Upload a PDF (multipart `file`) → `202` |
| `GET` | `/documents` | Your documents, with status, pages and chunks |
| `GET` / `DELETE` | `/documents/{id}` | Document status / delete it (with its chunks and file) |
| `POST` | `/documents/{id}/reprocess` | Run ingestion again |
| `GET` | `/documents/{id}/file` | The original PDF |
| `GET` | `/documents/{id}/pages/{n}/image` | Page `n` as a PNG |
| `GET` | `/documents/{id}/pages/{n}/highlights?chunk_id=` | Rectangles of the cited passage |
| `POST` | `/search` | Semantic search: `{query, top_k, document_ids?}` |
| `POST` | `/chat` | Full RAG answer: `{question, document_ids?, history?}` |
| `POST` | `/chat/stream` | Streamed answer over SSE, saved to a conversation |
| `GET` / `POST` | `/conversations` | List / create conversations |
| `GET` / `PATCH` / `DELETE` | `/conversations/{id}` | Messages / update title, documents, pin, unread, archive, section, project / delete |
| `GET` / `POST` | `/projects` | List / create projects |
| `PATCH` / `DELETE` | `/projects/{id}` | Update / delete a project (its conversations are kept) |
| `POST` | `/speech/transcribe` | Transcribe audio (any language) |
| `GET` / `POST` | `/study/tests` | Your tests / generate a test: `{document_ids?, difficulty, num_questions}` |
| `GET` / `DELETE` | `/study/tests/{id}` | A test with its attempts / delete it |
| `POST` | `/study/tests/{id}/attempts` | Submit answers → score out of 100 and the wrong questions |
| `GET` | `/study/tests/{id}/report` | The test as a PDF report (`503` if the reports service is off) |
| `POST` | `/study/generate` | Flashcards and a quick quiz |
| `GET` | `/health` | API and database health |

</details>

## ⚙️ Configuration

<details>
<summary><b>Environment variables</b> (all in <code>.env</code>)</summary>

| Variable | Default | Purpose |
|---|---|---|
| `GROQ_API_KEY` | – | Groq key, used for the LLM and for Whisper |
| `JWT_SECRET_KEY` | `change-me-…` | **Change it** to a long random string |
| `LLM_PROVIDER` | picked from the key you set | `groq`, `openai`, `anthropic` or `ollama` |
| `OPENAI_MODEL` | `openai/gpt-oss-120b` | Model for `groq` / `openai` |
| `ANTHROPIC_API_KEY`, `LLM_MODEL` | – , `claude-haiku-5-5` | For Claude |
| `OLLAMA_MODEL` | `qwen2.5:3b` | Free local model (slower on CPU) |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` / `TOP_K` | `800` / `150` / `4` | Chunk size and how many excerpts reach the LLM |
| `EMBEDDING_BACKEND` | `torch` | `onnx` is 2–3× faster on CPU; `lite` drops PyTorch entirely |
| `WORKER_CONCURRENCY` | `2` | PDFs processed in parallel |
| `MAX_UPLOAD_MB` | `50` | Maximum PDF size |
| `REPORTS_URL` | `http://reports:8080` | The Java reports service; empty turns reports off |

</details>

<details>
<summary><b>Running the tests and working on the frontend</b></summary>

```powershell
pip install -r requirements.txt pytest
pytest                                  # the end-to-end suite runs only against a database named *_test

cd frontend
npm install
npm test                                # Vitest
npm run typecheck                       # tsc --strict
npm run dev                             # http://localhost:5173 with hot reload, API on :8000

docker build -t lumen-reports reports   # compiles Java, runs JUnit, builds the image (no local JDK needed)
```

</details>

## 📁 Project layout

```
app/                    Python · FastAPI
├── main.py             app, startup, UI, /health
├── rag.py              vector search, prompts, streaming across 4 LLM providers
├── embeddings.py       embedding backends: torch / onnx / lite (ONNX int8, no PyTorch)
├── chunking.py         page-aware text extraction and overlapping chunks
├── celery_worker.py    asynchronous ingestion
├── pdf_view.py         page rendering and cited-passage location
├── study.py            test generation, guarded proofreading, grading
├── models.py           User, Document, DocumentChunk (vector + HNSW), Conversation, Project, StudyTest…
└── routers/            auth, users, documents, chat, conversations, projects, study, speech
frontend/src/           TypeScript · strict modules: api, state, chat, viewer, docs, convs, projects,
                        study, voice, holograms…; Vitest tests in __tests__/
reports/                Java 25 · Spring Boot 4: PDF reports with OpenPDF, JUnit tests
tests/                  pytest: unit and end-to-end
docker-compose.yml      api · worker · db · redis · reports · tunnel
```

## 🧭 Limitations and what's next

**Known limits today**
- Scanned PDFs with no text layer are marked `failed`, because there is no OCR yet.
- The language quality of generated tests depends on the LLM; a few slips can get through on the hard level.
- Groq's free tier has per-minute limits; when they are hit, the app shows a message and you can retry.

**Next steps I'd take**
- **OCR** fallback (Tesseract) for scanned documents.
- **Hybrid retrieval**: Postgres full-text (BM25-style) fused with vector search, then a cross-encoder re-ranker.
- An **evaluation set** of question/answer/page triples, to measure retrieval recall and answer faithfulness on every change.
- **CI on GitHub Actions** running the three test suites on every push.

---

## © Copyright

Copyright © 2026 Daniel George Ureche. All rights reserved.

The code is public so it can be read and evaluated. Copying, modifying, redistributing or using it commercially requires written permission. See [LICENSE](LICENSE).
