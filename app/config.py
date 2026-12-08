# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Configurare centralizată, citită din variabile de mediu (vezi .env.example)."""
import os


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, default))


def _database_urls(raw: str) -> tuple[str, str]:
    """Acceptă și URL-uri copiate direct din Neon/Supabase (postgresql://…?sslmode=require)
    și întoarce varianta pentru asyncpg (FastAPI) și pe cea pentru psycopg2 (procesare PDF)."""
    from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

    parts = urlsplit(raw)
    scheme = parts.scheme.split("+")[0].replace("postgres", "postgresql").replace("postgresqlql", "postgresql")
    query = dict(parse_qsl(parts.query))
    query.pop("channel_binding", None)  # nesuportat de asyncpg
    ssl = query.pop("sslmode", None) or query.pop("ssl", None)
    async_q, sync_q = dict(query), dict(query)
    if ssl:
        async_q["ssl"] = ssl
        sync_q["sslmode"] = ssl
    build = lambda driver, q: urlunsplit(  # noqa: E731
        (f"{scheme}+{driver}", parts.netloc, parts.path, urlencode(q), "")
    )
    return build("asyncpg", async_q), build("psycopg2", sync_q)


DATABASE_URL, _SYNC_URL = _database_urls(
    os.getenv("DATABASE_URL", "postgresql+asyncpg://rag_user:rag_password@localhost:5432/rag_db")
)
# Procesarea PDF-urilor folosește un driver sincron (psycopg2) – derivăm URL-ul automat.
SYNC_DATABASE_URL = os.getenv("SYNC_DATABASE_URL") or _SYNC_URL
# true = PDF-urile se procesează în procesul API-ului (fără Redis/Celery), pentru găzduire
# într-un singur container (Hugging Face Spaces, Render).
INLINE_PROCESSING = os.getenv("INLINE_PROCESSING", "false").lower() == "true"
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploaded_files")
MAX_UPLOAD_MB = _int("MAX_UPLOAD_MB", 50)

# Autentificare JWT
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "change-me-in-production-use-a-long-random-secret")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = _int("ACCESS_TOKEN_EXPIRE_MINUTES", 60 * 24)

# Embeddings
# Model multilingv (înțelege și româna); 384 de dimensiuni, ca schema din baza de date.
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "paraphrase-multilingual-MiniLM-L12-v2")
EMBEDDING_DIM = 384
# Fragmente mai mici = mai puțin text trimis la LLM = primul cuvânt apare mai repede.
CHUNK_SIZE = _int("CHUNK_SIZE", 800)
CHUNK_OVERLAP = _int("CHUNK_OVERLAP", 150)
# "torch" (implicit) sau "onnx" (de ~2-3x mai rapid pe CPU; necesită: pip install "optimum[onnxruntime]").
# "lite" = același model cuantizat int8, doar onnxruntime (fără PyTorch, ~250 MB RAM), din EMBEDDING_LITE_DIR.
EMBEDDING_BACKEND = os.getenv("EMBEDDING_BACKEND", "torch").lower()
EMBEDDING_LITE_DIR = os.getenv("EMBEDDING_LITE_DIR", "/opt/embedding-model")
# Încarcă modelele (embeddings + Ollama) la pornire, ca prima întrebare să nu aștepte.
WARMUP_ON_STARTUP = os.getenv("WARMUP_ON_STARTUP", "true").lower() == "true"

# Retrieval / LLM
TOP_K = _int("TOP_K", 4)
# Furnizorul LLM:
#   "groq"      – API găzduit, foarte rapid, are nivel gratuit (GROQ_API_KEY)
#   "openai"    – orice API compatibil OpenAI (OPENAI_BASE_URL + OPENAI_API_KEY)
#   "anthropic" – Claude (ANTHROPIC_API_KEY)
#   "ollama"    – model local, gratuit, dar lent pe CPU
# Implicit: primul furnizor pentru care există o cheie, altfel ollama.
def _default_provider() -> str:
    if os.getenv("GROQ_API_KEY"):
        return "groq"
    if os.getenv("ANTHROPIC_API_KEY"):
        return "anthropic"
    return "ollama"


LLM_PROVIDER = (os.getenv("LLM_PROVIDER") or _default_provider()).lower()
# Haiku e cel mai rapid model Claude și ajunge pentru întrebări pe documente.
LLM_MODEL = os.getenv("LLM_MODEL", "claude-haiku-5-5")
LLM_EFFORT = os.getenv("LLM_EFFORT", "low")  # low | medium | high | xhigh | max
LLM_MAX_TOKENS = _int("LLM_MAX_TOKENS", 16000)

# Ollama (model local)
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
OLLAMA_NUM_CTX = _int("OLLAMA_NUM_CTX", 4096)
# Cât timp rămâne modelul încărcat în memorie după ultima cerere (implicit Ollama: 5m).
OLLAMA_KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "30m")

# API-uri compatibile OpenAI (Groq, OpenRouter, Together etc.)
GROQ_BASE_URL = "https://api.groq.com/openai/v1"
# `or`: docker compose trimite variabilele nesetate ca șir gol, care trebuie tratat ca lipsă.
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL") or (
    GROQ_BASE_URL if LLM_PROVIDER == "groq" else "https://api.openai.com/v1"
)
OPENAI_API_KEY = os.getenv("GROQ_API_KEY") if LLM_PROVIDER == "groq" else os.getenv("OPENAI_API_KEY")
OPENAI_MODEL = os.getenv("OPENAI_MODEL") or (
    "openai/gpt-oss-120b" if LLM_PROVIDER == "groq" else "gpt-4o-mini"
)

# Dictare vocală: Whisper prin orice API compatibil OpenAI. Groq îl oferă gratuit și recunoaște singur limba.
if os.getenv("GROQ_API_KEY"):
    _speech_default = (GROQ_BASE_URL, os.getenv("GROQ_API_KEY"), "whisper-large-v3-turbo")
else:
    _speech_default = ("https://api.openai.com/v1", os.getenv("OPENAI_API_KEY"), "whisper-1")
SPEECH_BASE_URL = os.getenv("SPEECH_BASE_URL") or _speech_default[0]
SPEECH_API_KEY = os.getenv("SPEECH_API_KEY") or _speech_default[1]
SPEECH_MODEL = os.getenv("SPEECH_MODEL") or _speech_default[2]
MAX_AUDIO_MB = _int("MAX_AUDIO_MB", 15)

# Rapoarte PDF pentru teste: serviciul Java din reports/ (gol = funcția e oprită, de exemplu în imaginea lite)
REPORTS_URL = (os.getenv("REPORTS_URL") or "").rstrip("/")
