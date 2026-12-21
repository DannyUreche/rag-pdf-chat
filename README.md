<div align="center">

# ✦ Lumen

### Talk to your documents, and see exactly where every answer comes from.

**A full-stack RAG platform:** upload a PDF, ask it anything in any language, and get a streamed answer whose sources open **inside the PDF, on the right page, with the cited passage highlighted**. It also turns your documents into scored tests and PDF reports.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688?logo=fastapi&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Java](https://img.shields.io/badge/Java_25-Spring_Boot_4-6DB33F?logo=springboot&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-pgvector-4169E1?logo=postgresql&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-Redis-37814A?logo=celery&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![LLM](https://img.shields.io/badge/LLM-Groq_·_Claude_·_OpenAI_·_Ollama-8B5CF6)
![Tests](https://img.shields.io/badge/tests-63_automated-2EA44F)

<img src="docs/screenshots/05-viewer.jpg" alt="A conversation with the cited passage highlighted in the PDF" width="100%">

<sub>The interface is in Romanian; documents and questions can be in any language.</sub>

**[Features](#-features)** · **[How it works](#%EF%B8%8F-how-it-works)** · **[What makes it interesting](#-what-makes-it-interesting)** · **[Quality](#-quality-and-testing)** · **[Run it](#-run-it-in-3-commands)** · **[API](#-api)**

</div>

---

## 📊 At a glance

<div align="center">

| 🧩 **3 languages** | 🐳 **5 services** | 🧪 **63 tests** | 🧠 **4 LLM providers** | 🪶 **~350 MB** |
|:---:|:---:|:---:|:---:|:---:|
| Python · TypeScript · Java<br><sub>≈7,000 lines</sub> | API · worker · Postgres · Redis · reports<br><sub>+ optional public tunnel</sub> | pytest · Vitest · JUnit<br><sub>run inside the Docker build</sub> | Groq · Claude · OpenAI · Ollama<br><sub>switch with one setting</sub> | peak RAM of the "lite" build<br><sub>fits a free 512 MB host</sub> |

</div>

---

## ✨ Features

| | |
|---|---|
| 💬 **Chat with your PDFs** | Ask about one PDF or several. Answers appear word by word and cite their excerpts as `[1]`, `[2]`. |
| 📍 **Verifiable sources** | Click a citation: the PDF opens on the right page with the exact passage **highlighted in yellow**. The best source is shown first, the rest are one click away. |
| 🌍 **Cross-lingual search** | Multilingual embeddings: ask in English about a Romanian PDF, or the other way round. |
| 🎓 **Study mode** | Generate a test from a PDF (easy / medium / hard, 5–20 questions), answer on flip cards, get a score out of 100, retake it or practise only your mistakes. |
| 📄 **PDF reports** | Download any test as a typeset PDF: questions, right answers, your answers, explanations, source pages and score history. Built by a separate **Java** service. |
| 📁 **Projects** | Group PDFs and conversations by subject, each with its own instructions for the assistant ("answer in English", "explain like I'm new to this"). |
| 💾 **Organised conversations** | Auto-saved, grouped by day and searchable. Pin, rename, archive, mark unread, move to a section; every action has a keyboard shortcut. Export any conversation to Markdown. |
| 🎤 **Voice input** | Speak your question in any language; transcription runs on Whisper. |
| 🌀 **Hologram welcome screen** | Animated 3D holograms that you can spin with the mouse or a finger. |
| 🔐 **Accounts** | JWT authentication, bcrypt passwords, and every query is scoped to its owner. |

## 📸 Screenshots

<sub>Every screen of the app, from the first visit to the PDF report. The interface is in Romanian; the demo PDFs are one in Romanian (photosynthesis) and one in English (neural networks).</sub>

### 🚪 First visit

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-landing.jpg" alt="Landing page"><br><sub><b>Landing page:</b> an animated demo types a question and the answer, with its sources, live</sub></td>
    <td width="50%"><img src="docs/screenshots/02-register.jpg" alt="Creating an account"><br><sub><b>Create an account:</b> the bar under the password shows how strong it is</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/03-home.jpg" alt="Welcome screen with holograms"><br><sub><b>Welcome screen:</b> your PDF library on the left, 3D holograms you can spin, ready-made suggestions</sub></td>
    <td><img src="docs/screenshots/11-picker.jpg" alt="Choosing the PDF"><br><sub><b>Choose the PDF</b> (or several) that the new conversation is about</sub></td>
  </tr>
</table>

### 💬 Chatting with your PDFs

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/04-chat.jpg" alt="An answer with a citation"><br><sub><b>An answer with a citation <code>[2]</code>.</b> The project's instructions ("explain for a high-school student, with examples") shape the answer</sub></td>
    <td width="50%"><img src="docs/screenshots/05-viewer.jpg" alt="The cited passage highlighted in the PDF"><br><sub><b>Click the source:</b> the PDF opens on the right page with the exact passage <b>highlighted in yellow</b></sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/06-sources.jpg" alt="All sources"><br><sub><b>All the sources</b> the answer was built from, with page and relevance score</sub></td>
    <td><img src="docs/screenshots/07-crosslingual.jpg" alt="English question about a Romanian PDF"><br><sub><b>Any language:</b> a question in English, answered from a <b>Romanian</b> PDF</sub></td>
  </tr>
</table>

### 🗂️ Organising your work

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/08-conv-menu.jpg" alt="Conversation menu"><br><sub><b>Conversation menu:</b> unread, pin, rename, project, section, archive, delete, each with a key</sub></td>
    <td width="33%"><img src="docs/screenshots/09-search.jpg" alt="Searching conversations"><br><sub><b>Search</b> all conversations (<code>Ctrl</code>+<code>K</code>)</sub></td>
    <td width="33%"><img src="docs/screenshots/10-projects.jpg" alt="Projects"><br><sub><b>Projects:</b> PDFs and conversations grouped by subject</sub></td>
  </tr>
</table>

### 🎓 Study mode

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/12-study-setup.jpg" alt="New test"><br><sub><b>New test:</b> pick the PDF, the difficulty and 5–20 questions</sub></td>
    <td width="50%"><img src="docs/screenshots/13-test-wrong.jpg" alt="Wrong answer"><br><sub><b>Wrong answer:</b> the card flips to the right answer, the explanation and the page</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/14-test-result.jpg" alt="Test result"><br><sub><b>Score out of 100,</b> every answer at a glance and the history of attempts</sub></td>
    <td><img src="docs/screenshots/15-test-review.jpg" alt="Reviewing mistakes"><br><sub><b>Review your mistakes:</b> your answer, the correct one and why</sub></td>
  </tr>
</table>

### 📱 On a phone

<sub>The same app on a 390 px wide screen: the layout stacks into one column and every screen stays usable with a thumb.</sub>

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/19-phone-landing.jpg" alt="Landing page on a phone"><br><sub><b>Landing page</b></sub></td>
    <td width="25%"><img src="docs/screenshots/20-phone-welcome.jpg" alt="Welcome screen on a phone"><br><sub><b>Welcome</b> with the holograms</sub></td>
    <td width="25%"><img src="docs/screenshots/21-phone-library.jpg" alt="PDF library on a phone"><br><sub><b>Your PDFs</b> and upload</sub></td>
    <td width="25%"><img src="docs/screenshots/22-phone-conversations.jpg" alt="Conversations on a phone"><br><sub><b>Conversations</b>, pinned and by day</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/23-phone-chat.jpg" alt="Chat on a phone"><br><sub><b>Chat:</b> English question, Romanian PDF</sub></td>
    <td><img src="docs/screenshots/24-phone-viewer.jpg" alt="PDF viewer on a phone"><br><sub><b>The source</b> highlighted in the PDF</sub></td>
    <td><img src="docs/screenshots/25-phone-test-card.jpg" alt="Test card on a phone"><br><sub><b>Test:</b> a wrong answer flips the card</sub></td>
    <td><img src="docs/screenshots/26-phone-test-result.jpg" alt="Test result on a phone"><br><sub><b>Score</b> and next steps</sub></td>
  </tr>
</table>

### 📄 PDF report and API

<table>
  <tr>
    <td width="40%"><img src="docs/screenshots/16-report.png" alt="PDF report"><br><sub><b>PDF report</b> made by the Java service: stats, history, every question with the right answer</sub></td>
    <td width="60%"><img src="docs/screenshots/18-swagger.jpg" alt="Swagger API docs"><br><sub><b>API documentation</b> generated automatically at <code>/docs</code></sub></td>
  </tr>
</table>

---

## 🏗️ How it works

```mermaid
flowchart LR
    U["🌐 Browser"] --> A["⚡ FastAPI<br/>Python API"]
    A -- "new PDF" --> W["⚙️ Background worker<br/>Celery + Redis"]
    W -- "text pieces<br/>+ embeddings" --> P[("PostgreSQL<br/>+ pgvector")]
    A -- "find similar pieces" --> P
    A -- "question + pieces" --> L["🧠 LLM<br/>Groq"]
    A -- "test data" --> J["☕ Reports<br/>Java · Spring Boot"]
```

**When you upload a PDF**
1. The API saves the file and answers right away; the slow work happens in a **background worker**.
2. The worker reads the text page by page and cuts it into small pieces (*chunks*).
3. Each piece is turned into an **embedding**: a list of numbers that captures its meaning.
4. The pieces and their embeddings are stored in **PostgreSQL** with the **pgvector** extension.

**When you ask a question**
1. The question is turned into an embedding too.
2. The database returns the pieces whose meaning is **closest** to the question, only from your own documents.
3. These pieces are sent to the **LLM** together with the question. It answers using only them and cites them as `[1]`, `[2]`.
4. The answer appears **word by word**, like in ChatGPT.
5. Click a citation and the PDF opens on that page, with the passage **highlighted in yellow**.

This technique is called **RAG** (*Retrieval-Augmented Generation*): first find the relevant text, then let the AI answer from it, so it does not make things up.

---

## 💡 What makes it interesting

### 📍 Answers you can check
Most chatbots just say "page 12". Lumen opens the PDF and **highlights the exact passage** it used, so you can see whether the answer is true.

### 🌍 Search by meaning, in any language
The search does not look for the same words, it looks for the **same meaning**. That is why you can ask in English about a Romanian document.

### 🔐 Each user sees only their own data
Accounts use JWT login and hashed passwords. Every search is filtered by the owner, and an automated test checks that one user cannot open another user's documents.

### 🎓 Tests written by AI, graded by code
The AI writes the questions. The **server** then shuffles the answers, grades them and calculates the score, so the AI cannot get the score wrong. A second AI pass fixes the spelling of the questions.

### ☕ Three languages working together
- **Python** runs the AI part.
- **TypeScript** runs the interface.
- A small **Java (Spring Boot)** service creates the PDF reports.

Each one runs in its own **Docker** container, and the containers talk to each other over HTTP.

### 🪶 Runs on a free server
A "lite" version uses a smaller, compressed copy of the same AI model. It fits in **512 MB of RAM**, so it can be hosted for free.

---

## 🧪 Quality and testing

| Suite | Tests | What it checks |
|---|:---:|---|
| **pytest** (Python) | 35 | text splitting, login and passwords, PDF highlighting, test grading, and the whole flow: account → upload → question → test → report → delete |
| **Vitest** (TypeScript) | 20 | message formatting, choosing the best source, password strength |
| **JUnit** (Java) | 8 | the PDF report and its REST endpoint |

The tests run **inside the Docker build**: if a test fails, the app is not built.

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
| **Background jobs** | Celery + Redis |
| **Search** | PostgreSQL 16 + pgvector (search by meaning) |
| **Embeddings** | a multilingual sentence-transformers model that runs locally, no API needed |
| **PDF** | PyMuPDF: text extraction, page rendering, passage location |
| **LLM** | Groq (`openai/gpt-oss-120b`), OpenAI-compatible APIs, Anthropic Claude, Ollama |
| **Voice** | Whisper (`whisper-large-v3-turbo` on Groq) |
| **Reports** | Java 25, Spring Boot 4, OpenPDF, JUnit, Maven |
| **Frontend** | TypeScript, Vite, Vitest |
| **Security** | JWT login, bcrypt-hashed passwords, each user sees only their own data |
| **Infrastructure** | Docker Compose, Cloudflare tunnel |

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
- **Better search**: combine keyword search with meaning-based search.
- A set of **test questions with known answers**, to measure how often the app finds the right page.
- **CI on GitHub Actions** running the three test suites on every push.

---

## © Copyright

Copyright © 2026 Daniel George Ureche. All rights reserved.

The code is public so it can be read and evaluated. Copying, modifying, redistributing or using it commercially requires written permission. See [LICENSE](LICENSE).
