<div align="center">

# ✦ Lumen

### Talk to your documents.

Upload a PDF and ask it anything, in any language. Every answer comes with its **exact source**: the page and the passage, highlighted in yellow right inside the PDF.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-pgvector-4169E1?logo=postgresql&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-Redis-37814A?logo=celery&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![LLM](https://img.shields.io/badge/LLM-Groq_·_Claude_·_Ollama-8B5CF6)
![Tests](https://img.shields.io/badge/tests-pytest-0A9EDC?logo=pytest&logoColor=white)

<img src="docs/screenshots/03-chat-viewer.jpg" alt="A conversation with the cited passage highlighted in the PDF" width="100%">

<sub>The interface is in Romanian; it works with documents and questions in any language.</sub>

</div>

---

## ✨ Features

| | |
|---|---|
| 💬 **Chat with your PDFs** | Pick one PDF (or several) and ask questions. Answers stream in word by word and cite the excerpts they use: `[1]`, `[2]`. |
| 📍 **Exact source, inside the PDF** | Click a source and the PDF opens on the right, on the right page, with the cited passage **highlighted in yellow**. Only the best source is shown by default; the rest are one click away. |
| ⬆️ **Upload from anywhere** | The sidebar opens on **Documente**, and an **Încarcă PDF nou** button sits right above **Conversație nouă**. |
| 💾 **Saved conversations** | Every conversation is saved automatically in the sidebar, grouped by day and searchable. Reopen one any time and pick up where you left off. |
| 📁 **Projects** | Group PDFs and conversations by subject (thesis, an exam, a contract). Each project has its own PDFs, a description and instructions for Lumen ("answer in English", "explain like I'm new to this"). New chats inside a project search only its PDFs and follow its instructions. Switch projects from the sidebar, or add any conversation to a project from its `⋯` menu. |
| 🗂️ **Organise conversations** | Each conversation has a `⋯` menu (or right click): mark as unread, pin to the top, rename, move to a section, archive, delete. Every action also has a key: `U` `P` `R` `A` `D`. Click the title above the chat to rename it there. |
| 📝 **Export to Markdown** | Download any conversation as a `.md` file, with the documents it used and the page of every source. |
| ⌨️ **Keyboard shortcuts** | `/` jumps to the question box, `Ctrl`+`K` searches your conversations. |
| 🌀 **Hologram welcome screen** | 3D line-art holograms rise from projectors beside the orb and spin on their own. Drag or flick them with the mouse or a finger to turn them; double click or double tap to skip to the next scene. On phones they shrink to sit beside the orb. |
| 🎤 **Voice input in any language** | Click the microphone and speak Romanian, English or any other language. Transcription is done with Whisper. |
| 🎓 **Study mode: scored tests** | Choose the PDF, the difficulty (easy / medium / hard) and 5–20 questions. You get a test with flip cards and a score out of 100. Tests are saved as "Test 1, Test 2…", and you can retake a whole test or practise only your mistakes. |
| 🌍 **Multilingual** | Multilingual embeddings: ask in English about a Romanian PDF, or the other way round. |
| 🔐 **Separate accounts** | JWT authentication and bcrypt-hashed passwords. Each user only sees their own documents, conversations and tests. |

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-landing.jpg" alt="Landing page"><br><sub><b>Landing page</b> with an animated demo</sub></td>
    <td width="50%"><img src="docs/screenshots/02-picker.jpg" alt="Choosing the PDF"><br><sub><b>Choose the PDF</b> the conversation is about</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/04-test-setup.jpg" alt="Test setup"><br><sub><b>New test:</b> PDF, difficulty, number of questions</sub></td>
    <td><img src="docs/screenshots/05-test-card.jpg" alt="A card flipped after a wrong answer"><br><sub><b>Wrong answer:</b> the card flips with the explanation and the page</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/06-test-result.jpg" alt="Test result"><br><sub><b>Score out of 100</b> and the history of attempts</sub></td>
    <td><img src="docs/screenshots/07-test-review.jpg" alt="Wrong answers"><br><sub><b>Mistakes:</b> your answer, the correct one and the explanation</sub></td>
  </tr>
</table>

---

## 🚀 Getting started, step by step (Windows)

### What you need

1. **[Docker Desktop](https://www.docker.com/products/docker-desktop/)**, installed and running (the whale icon must be green).
2. **[Git](https://git-scm.com/download/win)**.
3. A free **Groq API key**: go to [console.groq.com/keys](https://console.groq.com/keys) and click *Create API Key*.

> 💡 **PowerShell or cmd?** Check the window title or, in VS Code, the top right of the *Terminal* panel. Only copying files and searching the logs differ between the two; both variants are given below.

### First run

**1. Download the project and open its folder**

```powershell
git clone https://github.com/DannyUreche/rag-pdf-chat.git
cd rag-pdf-chat
```
*(same in PowerShell and cmd)*

**2. Create the `.env` configuration file**

| PowerShell | cmd |
|---|---|
| `Copy-Item .env.example .env` | `copy .env.example .env` |

**3. Put your Groq key in `.env`**

```powershell
notepad .env
```
Fill in `GROQ_API_KEY=` with your key, and put a long random string after `JWT_SECRET_KEY=`. Save and close.

> ⚠️ `.env` stays on your computer: it is listed in `.gitignore` and never reaches GitHub. Never share your key.

**4. Build and start the app**

```powershell
docker compose up -d --build
```
The first run takes a few minutes, because it downloads the images and the embedding model.

**5. Check that everything is running**

```powershell
docker compose ps
```
You should see `rag_api`, `rag_worker`, `rag_postgres` and `rag_redis` as *Up* (*healthy*).

**6. Open the app** 🎉

👉 **http://localhost:8000**: click *Cont nou* (new account), create your account and upload your first PDF from the *Documente* (documents) panel.

### Everyday use

| What you want | Command (PowerShell and cmd) |
|---|---|
| ▶️ Start the app | `docker compose up -d` |
| ⏹️ Stop the app | `docker compose stop` |
| 🔄 Rebuild after a code change | `docker compose up -d --build` |
| 📜 Follow the server logs | `docker compose logs -f api` *(Ctrl+C to exit)* |
| 🩺 Check the status | `docker compose ps` |

The interactive API documentation (Swagger) is at **http://localhost:8000/docs**.

---

## 🌍 Public link: show the app to someone in another city

The app runs on your laptop, and a **Cloudflare tunnel** (free, no account needed) gives it a public address such as `https://some-random-words.trycloudflare.com`. The other person opens the link on any device, with nothing to install.

**1. Start the app** (if it is not running already):

```powershell
docker compose up -d
```

**2. Start the tunnel:**

```powershell
docker compose --profile share up -d tunnel
```

**3. Wait about 10 seconds, then print the link:**

| PowerShell | cmd |
|---|---|
| `docker logs rag_tunnel 2>&1 \| Select-String trycloudflare` | `docker logs rag_tunnel 2>&1 \| findstr trycloudflare` |

The link is the `https://….trycloudflare.com` address on the **last** line printed. If nothing shows up, wait a few more seconds and run the command again.

<details>
<summary><b>PowerShell: print only the link</b></summary>

```powershell
docker logs --since 5m rag_tunnel 2>&1 | Select-String -Pattern 'https://\S+trycloudflare\.com' | ForEach-Object { $_.Matches.Value } | Select-Object -Last 1
```
</details>

**4. Test the link.** Open it in a private window (Ctrl+Shift+N) or on your phone using mobile data, to see it exactly as the other person will. Then send it.

**5. When you are done, stop the tunnel:**

```powershell
docker compose --profile share stop tunnel
```

> 📌 **Keep in mind**
> - The link only works while your laptop is on, not asleep, and Docker is running.
> - Every time the tunnel restarts you get a **new** link.
> - Questions, voice input and tests use your Groq key, so they count against your free quota.
> - `docker compose stop` does **not** stop the tunnel. To stop everything, tunnel included, run `docker compose --profile share stop`.

---

## 🏗️ How it works

```mermaid
flowchart LR
    U["🌐 Browser<br/>single-page UI"] -- "REST + SSE" --> A["⚡ FastAPI<br/>async"]
    A -- "upload → task" --> R[("Redis")]
    R --> W["⚙️ Celery worker"]
    W -- "PyMuPDF → chunks<br/>→ embeddings" --> P[("PostgreSQL<br/>+ pgvector")]
    A -- "vector search<br/>HNSW · cosine" --> P
    A -- "numbered excerpts" --> L["🧠 LLM<br/>Groq / Claude / Ollama"]
    L -- "cited answer<br/>token by token" --> A
    A -- "audio" --> WH["🎤 Whisper"]
    A -- "test JSON" --> J["☕ Reports<br/>Spring Boot"]
    J -- "PDF report" --> A
```

1. **Upload.** The PDF is saved and the API answers immediately with `202 Accepted`. A Celery worker extracts the text page by page (PyMuPDF), splits it into overlapping chunks that keep their page number, embeds them with the multilingual `paraphrase-multilingual-MiniLM-L12-v2` model (384 dimensions, runs locally) and stores them in pgvector. Document status: `pending → processing → completed | failed`.
2. **Question.** The question is embedded and PostgreSQL finds the closest chunks (cosine distance, HNSW index), only among the user's own documents.
3. **Answer.** The chunks are sent to the LLM as numbered excerpts. The answer cites them and is streamed to the browser token by token over Server-Sent Events.
4. **Source in the PDF.** The server renders the page as an image and locates the cited passage by matching word trigrams; the browser underlines those rectangles in yellow.
5. **Tests.** From excerpts spread across the whole document, the LLM writes 4-option questions at the chosen level. A second pass proofreads the language against the original text. Options are shuffled, and grading and scoring happen on the server.
6. **Reports.** A test can be downloaded as a PDF: every question with the right answer, your last answers, the explanations, the pages they came from and the score history. The Python API sends the test to a small Java service (Spring Boot + OpenPDF, in `reports/`), which lays out the PDF with an embedded font so the Romanian letters show correctly.

## 🛠️ Tech stack

| Area | Technologies |
|---|---|
| **Backend** | FastAPI, async SQLAlchemy 2 (`asyncpg`), Pydantic, Server-Sent Events |
| **Background jobs** | Celery + Redis |
| **Database** | PostgreSQL 16 + pgvector (HNSW index) |
| **PDF** | PyMuPDF: text extraction, page rendering, highlighting |
| **Embeddings** | sentence-transformers (PyTorch), or ONNX Runtime + SentencePiece (the "lite" build) |
| **LLM** | Groq (`openai/gpt-oss-120b`), any OpenAI-compatible API, Claude, Ollama |
| **Voice** | Whisper (`whisper-large-v3-turbo` on Groq) |
| **Security** | JWT (OAuth2 password flow), bcrypt |
| **Reports** | Java 25, Spring Boot 4, OpenPDF, JUnit; a separate container on the internal network |
| **Frontend** | TypeScript (strict) in small modules, no framework, built with Vite; tested with Vitest. The built files are served by FastAPI |
| **Infrastructure** | Docker Compose, Cloudflare tunnel, pytest |

## 📡 API

<details>
<summary><b>All endpoints</b> (full details at <code>/docs</code>)</summary>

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
| `GET` | `/documents/{id}/pages/{n}/image` | Page `n` as a PNG image |
| `GET` | `/documents/{id}/pages/{n}/highlights?chunk_id=` | Rectangles of the cited passage on that page |
| `POST` | `/search` | Semantic search: `{query, top_k, document_ids?}` |
| `POST` | `/chat` | Full RAG answer: `{question, document_ids?, history?}` |
| `POST` | `/chat/stream` | Streamed answer (SSE: `conversation`, `sources`, `token`, `done`), saved to a conversation; `project_id` puts a new conversation in a project |
| `GET` / `POST` | `/conversations` | List conversations / create one |
| `GET` / `PATCH` / `DELETE` | `/conversations/{id}` | Messages / change `title`, `document_ids`, `pinned`, `unread`, `archived`, `section`, `project_id` (`""` removes the last two) / delete |
| `GET` / `POST` | `/projects` | Your projects / create one: `{name, description?, instructions?, document_ids?}` |
| `PATCH` / `DELETE` | `/projects/{id}` | Change a project / delete it (its conversations stay, without a project) |
| `POST` | `/speech/transcribe` | Transcribe audio (any language) |
| `GET` / `POST` | `/study/tests` | Your tests / new test: `{document_ids?, difficulty, num_questions}` |
| `GET` / `DELETE` | `/study/tests/{id}` | A test with its attempt history / delete it |
| `GET` | `/study/tests/{id}/report` | The test as a PDF report (needs the reports service; `503` without it) |
| `POST` | `/study/tests/{id}/attempts` | Submit answers → score out of 100 and the wrong questions |
| `POST` | `/study/generate` | Flashcards and a quick quiz |
| `GET` | `/health` | API and database health |

</details>

## ⚙️ Configuration

All settings go in `.env`. The most important ones:

| Variable | Default | Purpose |
|---|---|---|
| `GROQ_API_KEY` | – | Groq key: used for the LLM and for Whisper |
| `JWT_SECRET_KEY` | `change-me-…` | **Change it** to a long random string |
| `LLM_PROVIDER` | picked from the key you set | `groq`, `openai`, `anthropic` or `ollama` |
| `OPENAI_MODEL` | `openai/gpt-oss-120b` | Model for `groq` / `openai` |
| `ANTHROPIC_API_KEY`, `LLM_MODEL` | – , `claude-haiku-5-5` | For Claude |
| `OLLAMA_MODEL` | `qwen2.5:3b` | Free local model (slower on CPU) |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` / `TOP_K` | `800` / `150` / `4` | Chunk size and how many excerpts reach the LLM |
| `EMBEDDING_BACKEND` | `torch` | `onnx` is 2–3× faster on CPU; `lite` is the build without PyTorch |
| `WORKER_CONCURRENCY` | `2` | PDFs processed in parallel |
| `MAX_UPLOAD_MB` | `50` | Maximum PDF size |
| `REPORTS_URL` | `http://reports:8080` | The Java reports service; empty turns PDF reports off |

## ☁️ Free hosting (512 MB RAM)

The root `Dockerfile` builds a **lite** image for free hosting tiers:

- no PyTorch: the same embedding model runs as ONNX int8 (`EMBEDDING_BACKEND=lite`);
- no Redis or Celery: PDFs are processed inside the API (`INLINE_PROCESSING=true`).
- no reports service: PDF reports are off unless you run `reports/` somewhere and set `REPORTS_URL`.

It peaks at about 350 MB while indexing. It runs on any service that can build a `Dockerfile` (for example Azure for Students), together with a free Postgres database that supports pgvector, such as [Neon](https://neon.tech). Set `DATABASE_URL`, `GROQ_API_KEY` and `JWT_SECRET_KEY`, use port `8000` and the `/health` health check.

## 🧪 Tests

```powershell
pip install -r requirements.txt pytest
pytest
```

Unit tests cover text chunking, security (passwords, JWT), prompt building, PDF highlighting, transcription and test generation (parsing, proofreading, scoring). `tests/test_api.py` runs the whole flow: register → log in → upload → indexing → search → chat → scored tests → user isolation → delete. It only runs against a database whose name ends in `_test` (`rag_test` by default) and skips any other database, so it can never wipe real data.

The frontend has its own type check and unit tests (Markdown rendering, citations, formatting, source ranking):

```powershell
cd frontend
npm install
npm test            # Vitest
npm run typecheck   # tsc, strict mode
```

The Java reports service is built and tested with Maven inside Docker, so no local Java is needed:

```powershell
docker build -t lumen-reports reports   # compiles, runs the JUnit tests, then builds the image
```

### Working on the frontend

Docker builds the frontend for you, so you only need Node.js 22+ to change it. With the API running on port 8000:

```powershell
cd frontend
npm run dev         # http://localhost:5173, reloads on every save; API calls go to localhost:8000
npm run build       # writes app/static, which FastAPI serves
```

## 📁 Project layout

```
app/
├── main.py            FastAPI app, startup, UI, /health
├── config.py          settings from environment variables
├── models.py          User, Document, DocumentChunk (vector + HNSW), Conversation, StudyTest…
├── chunking.py        text extraction and chunking
├── embeddings.py      embedding model (torch / onnx / lite)
├── celery_worker.py   background PDF processing
├── rag.py             vector search and answer generation
├── pdf_view.py        page rendering and cited-passage highlighting
├── study.py           test generation, proofreading and scoring
├── routers/           auth, users, documents, chat, conversations, projects, study, speech
└── static/            the built frontend (generated, not in git)
frontend/
├── index.html         page markup
└── src/               TypeScript modules: api, state, auth, docs, chat, convs, projects,
                       picker, viewer, voice, study, landing, background, holograms; tests in __tests__/
reports/               Java 25 + Spring Boot: PDF reports of tests (OpenPDF), JUnit tests
tests/                 pytest
docs/screenshots/      the screenshots in this README
```

## ⚠️ Limitations

- Scanned PDFs without a text layer are marked `failed` (there is no OCR).
- The language quality of generated tests depends on the LLM; on the hard level a few grammar slips can still get through.
- Groq's free tier has per-minute limits; when they are hit the app shows a message and you can retry a few seconds later.

## © Copyright

Copyright © 2026 Daniel George Ureche. All rights reserved.

The code is public so it can be read and evaluated. Copying, changing, redistributing or using it commercially needs written permission. See [LICENSE](LICENSE).
