# Imagine ușoară pentru găzduiri gratuite (Koyeb / orice serviciu Docker cu 512 MB RAM).
# Baza de date e externă (ex. Neon): setează DATABASE_URL și GROQ_API_KEY ca secrete.
# Pentru dezvoltare locală cu Postgres, Redis și Celery folosește docker compose (docker/app.Dockerfile).
# 1) Frontendul: TypeScript compilat cu Vite (frontend/ -> /web/dist)
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
# the unit tests must pass, and the build type-checks the code, before an image is made
RUN npm test
RUN npm run build -- --outDir dist

# 2) Backendul Python
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 MALLOC_ARENA_MAX=2

WORKDIR /code
COPY requirements-lite.txt .
RUN pip install -r requirements-lite.txt

# Modelul paraphrase-multilingual-MiniLM-L12-v2 exportat ONNX și cuantizat int8 (~120 MB), descărcat la build.
ENV EMBEDDING_LITE_DIR=/opt/embedding-model
RUN python -c "from huggingface_hub import hf_hub_download as d; o='/opt/embedding-model'; d('Xenova/paraphrase-multilingual-MiniLM-L12-v2', 'onnx/model_quantized.onnx', local_dir=o); d('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2', 'sentencepiece.bpe.model', local_dir=o)" \
 && mv /opt/embedding-model/onnx/model_quantized.onnx /opt/embedding-model/ \
 && rm -rf /opt/embedding-model/onnx /opt/embedding-model/.cache

COPY app ./app
COPY --from=web /web/dist ./app/static

ENV EMBEDDING_BACKEND=lite \
    INLINE_PROCESSING=true \
    UPLOAD_DIR=/tmp/uploads \
    PORT=8000

EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
