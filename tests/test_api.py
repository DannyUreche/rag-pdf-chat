# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Test de integrare end-to-end: necesită PostgreSQL cu pgvector (vezi DATABASE_URL din conftest).
Modelul de embeddings și Celery sunt înlocuite cu variante deterministe/sincrone."""
import hashlib
import json
import math
import re

import pymupdf
import pytest
from sqlalchemy import text

from app import config
from app.config import EMBEDDING_DIM


def fake_embed(texts: list[str]) -> list[list[float]]:
    """Bag-of-words cu hashing: texte cu cuvinte comune au vectori apropiați."""
    out = []
    for t in texts:
        v = [0.0] * EMBEDDING_DIM
        for w in re.findall(r"\w+", t.lower()):
            v[int(hashlib.md5(w.encode()).hexdigest(), 16) % EMBEDDING_DIM] += 1.0
        n = math.sqrt(sum(x * x for x in v)) or 1.0
        out.append([x / n for x in v])
    return out


def make_pdf(path, pages):
    doc = pymupdf.open()
    for txt in pages:
        doc.new_page().insert_textbox(pymupdf.Rect(72, 72, 540, 770), txt)
    doc.save(path)
    return path


@pytest.fixture
def anyio_backend():
    return "asyncio"


async def _db_available() -> bool:
    from app.database import engine

    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.mark.anyio
async def test_full_flow(tmp_path, monkeypatch):
    import httpx

    from app import celery_worker
    from app.database import Base, engine
    from app.init_db import init_models
    from app.main import app
    from app.routers import chat as chat_router

    # Testul șterge toate tabelele: refuză orice bază care nu e una de test (ex. rag_db din Docker).
    if not (engine.url.database or "").endswith("_test"):
        await engine.dispose()
        pytest.skip(f"baza '{engine.url.database}' nu e o bază de test (*_test)")
    if not await _db_available():
        await engine.dispose()
        pytest.skip("PostgreSQL indisponibil")

    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.drop_all)
    await init_models()

    monkeypatch.setattr(config, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(chat_router, "embed_query", lambda q: fake_embed([q])[0])

    class FakeTask:
        id = "fake-task"

    def run_now(document_id):
        with celery_worker.get_sync_session() as s:
            celery_worker.process_document(document_id, s, embed_fn=fake_embed)
        return FakeTask()

    monkeypatch.setattr(celery_worker.process_pdf_task, "delay", run_now)

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        assert (await c.get("/health")).json()["database"] == "ok"

        # Înregistrare + login
        r = await c.post("/users/", json={"email": "Ana@Example.com", "password": "parola1234"})
        assert r.status_code == 201, r.text
        assert (await c.post("/users/", json={"email": "ana@example.com", "password": "parola1234"})).status_code == 400
        assert (await c.post("/auth/token", data={"username": "ana@example.com", "password": "gresit123"})).status_code == 401
        r = await c.post("/auth/token", data={"username": "ana@example.com", "password": "parola1234"})
        h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        assert (await c.get("/users/me", headers=h)).json()["email"] == "ana@example.com"

        # Rutele protejate cer autentificare
        assert (await c.get("/documents")).status_code == 401

        # Upload invalid
        r = await c.post("/documents/upload", headers=h, files={"file": ("x.pdf", b"not a pdf", "application/pdf")})
        assert r.status_code == 400
        r = await c.post("/documents/upload", headers=h, files={"file": ("x.txt", b"%PDF-", "text/plain")})
        assert r.status_code == 400

        # Upload valid -> procesat (sincron în test)
        pdf = make_pdf(tmp_path / "src.pdf", [
            "Pisicile sunt animale domestice. Pisicile dorm mult si torc.",
            "Capitala Frantei este Paris. Turnul Eiffel se afla in Paris.",
        ])
        r = await c.post("/documents/upload", headers=h, files={"file": ("cunostinte.pdf", pdf.read_bytes(), "application/pdf")})
        assert r.status_code == 202, r.text
        doc_id = r.json()["document_id"]

        r = await c.get(f"/documents/{doc_id}", headers=h)
        d = r.json()
        assert d["status"] == "completed", d
        assert d["num_pages"] == 2 and d["num_chunks"] == 2

        # PDF fără text -> failed cu mesaj
        empty = make_pdf(tmp_path / "empty.pdf", [""])
        r = await c.post("/documents/upload", headers=h, files={"file": ("gol.pdf", empty.read_bytes(), "application/pdf")})
        bad_id = r.json()["document_id"]
        bad = (await c.get(f"/documents/{bad_id}", headers=h)).json()
        assert bad["status"] == "failed" and "text" in bad["error_message"]

        docs = (await c.get("/documents", headers=h)).json()
        assert {x["id"] for x in docs} == {doc_id, bad_id}

        # Căutare semantică
        r = await c.post("/search", headers=h, json={"query": "Care este capitala Frantei Paris", "top_k": 2})
        res = r.json()["results"]
        assert res[0]["page_number"] == 2 and res[0]["filename"] == "cunostinte.pdf"
        assert res[0]["score"] >= res[1]["score"]

        # Chat fără LLM configurat -> răspuns explicativ + surse
        r = await c.post("/chat", headers=h, json={"question": "Ce fac pisicile?", "top_k": 1})
        body = r.json()
        assert "ANTHROPIC_API_KEY" in body["answer"]
        assert body["sources"][0]["page_number"] == 1

        # Chat-ul include și începutul documentului (pentru întrebări despre titlu)
        r = await c.post("/chat", headers=h, json={"question": "Capitala Frantei Paris", "top_k": 1})
        src = r.json()["sources"]
        assert [(x["page_number"], x["chunk_index"]) for x in src] == [(1, 0), (2, 1)]

        # Documentele vectorizate cu alt model sunt reprocesate la pornire
        from app.main import reprocess_outdated_documents
        async with engine.begin() as conn:
            await conn.execute(text("UPDATE documents SET embedding_model = 'old-model' WHERE id = :i"), {"i": doc_id})
        await reprocess_outdated_documents()
        d = (await c.get(f"/documents/{doc_id}", headers=h)).json()
        assert d["status"] == "completed"
        async with engine.connect() as conn:
            m = (await conn.execute(text("SELECT embedding_model FROM documents WHERE id = :i"), {"i": doc_id})).scalar()
        assert m == config.EMBEDDING_MODEL

        # Streaming SSE
        async with c.stream("POST", "/chat/stream", headers=h, json={"question": "pisicile"}) as s:
            raw = "".join([chunk async for chunk in s.aiter_text()])
        assert raw.startswith("event: conversation") and "event: sources" in raw and "event: done" in raw

        # Conversațiile se pot fixa sus în listă
        cid = (await c.post("/conversations", headers=h, json={"title": "De fixat"})).json()["id"]
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"pinned": True})
        assert r.status_code == 200 and r.json()["pinned"] is True
        listed = {x["id"]: x for x in (await c.get("/conversations", headers=h)).json()}
        assert listed[cid]["pinned"] is True and all(x["pinned"] is False for k, x in listed.items() if k != cid)

        # ... și marca drept necitite, până le deschizi din nou
        assert listed[cid]["unread"] is False
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"unread": True})
        assert r.json()["unread"] is True and r.json()["pinned"] is True

        # Arhivarea o scoate și din cele fixate
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"archived": True})
        assert r.json()["archived"] is True and r.json()["pinned"] is False

        # Secțiuni: un nume le grupează, un șir gol o scoate din secțiune
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"section": "  Licență  "})
        assert r.json()["section"] == "Licență"
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"title": "Alt titlu"})
        assert r.json()["section"] == "Licență"
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"section": ""})
        assert r.json()["section"] is None

        # Proiecte: nume, PDF-uri proprii și instrucțiuni
        r = await c.post("/projects", headers=h, json={"name": " Licență ", "document_ids": [doc_id], "instructions": "Răspunde scurt."})
        assert r.status_code == 201
        proj = r.json()
        assert proj["name"] == "Licență" and proj["document_ids"] == [doc_id] and proj["instructions"] == "Răspunde scurt."
        r = await c.post("/projects", headers=h, json={"name": "Străin", "document_ids": ["nu-exista"]})
        assert r.status_code == 422
        r = await c.patch(f"/projects/{proj['id']}", headers=h, json={"name": "Disertație", "document_ids": [], "instructions": ""})
        assert r.json()["name"] == "Disertație" and r.json()["document_ids"] == [] and r.json()["instructions"] is None
        assert [p["name"] for p in (await c.get("/projects", headers=h)).json()] == ["Disertație"]

        # Conversațiile intră într-un proiect și rămân când proiectul e șters
        r = await c.post("/conversations", headers=h, json={"title": "În proiect", "project_id": proj["id"]})
        pc = r.json()["id"]
        assert r.json()["project_id"] == proj["id"]
        r = await c.patch(f"/conversations/{cid}", headers=h, json={"project_id": proj["id"]})
        assert r.json()["project_id"] == proj["id"]
        assert (await c.patch(f"/conversations/{cid}", headers=h, json={"project_id": "nu-exista"})).status_code == 404
        assert (await c.delete(f"/projects/{proj['id']}", headers=h)).status_code == 204
        listed = {x["id"]: x for x in (await c.get("/conversations", headers=h)).json()}
        assert listed[pc]["project_id"] is None and listed[cid]["project_id"] is None
        assert (await c.get("/projects", headers=h)).json() == []

        # O conversație nouă dintr-un proiect primește instrucțiunile proiectului
        from app import rag as rag_module
        seen = {}

        async def fake_llm(messages, system=rag_module.SYSTEM_PROMPT, json_mode=False):
            seen["system"] = system
            yield "ok"

        real = (rag_module.llm_configured, rag_module._stream_llm)
        monkeypatch.setattr(rag_module, "llm_configured", lambda: True)
        monkeypatch.setattr(rag_module, "_stream_llm", fake_llm)
        pid = (await c.post("/projects", headers=h, json={"name": "Pisici", "instructions": "Răspunde ca un pirat."})).json()["id"]
        async with c.stream("POST", "/chat/stream", headers=h, json={"question": "pisicile", "project_id": pid}) as s:
            raw = "".join([chunk async for chunk in s.aiter_text()])
        conv_event = json.loads(raw.split("event: conversation\ndata: ")[1].split("\n")[0])
        assert conv_event["project_id"] == pid
        assert seen["system"].startswith(rag_module.SYSTEM_PROMPT) and seen["system"].endswith("Răspunde ca un pirat.")
        monkeypatch.setattr(rag_module, "llm_configured", real[0])
        monkeypatch.setattr(rag_module, "_stream_llm", real[1])

        # Mod studiu: fără LLM configurat -> mesaj clar
        r = await c.post("/study/generate", headers=h, json={})
        assert r.status_code == 422 and "configurat" in r.json()["detail"]

        # Mod studiu cu un LLM simulat: flashcard-urile primesc sursa (fișier + pagină)
        from app import study as study_module

        async def fake_complete(messages, system, json_mode=False):
            assert "[1] (cunostinte.pdf, page 1)" in messages[0]["content"]
            return json.dumps({
                "flashcards": [{"question": "Ce fac pisicile?", "answer": "Dorm și torc.", "source": 1}],
                "quiz": [{"question": "Capitala Franței?", "options": ["Lyon", "Paris"], "answer": 1, "source": 2}],
            })

        monkeypatch.setattr(study_module.rag, "llm_configured", lambda: True)
        monkeypatch.setattr(study_module.rag, "complete", fake_complete)
        r = await c.post("/study/generate", headers=h, json={"document_ids": [doc_id]})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["flashcards"][0]["source"]["page_number"] == 1
        assert body["quiz"][0]["source"]["page_number"] == 2 and body["quiz"][0]["answer"] == 1

        # Teste salvate: generare „Test 1”, rezolvare cu punctaj din 100
        async def fake_test(messages, system, json_mode=False):
            assert "HARD" in system
            return json.dumps({"questions": [
                {"question": f"Întrebarea {i}", "options": ["a", "b", "c", "d"], "answer": 0, "source": 1}
                for i in range(5)
            ]})

        monkeypatch.setattr(study_module.rag, "complete", fake_test)
        r = await c.post("/study/tests", headers=h, json={"difficulty": "greu", "num_questions": 5})
        assert r.status_code == 201, r.text
        test = r.json()
        assert test["title"] == "Test 1" and test["num_questions"] == 5 and test["attempts"] == 0
        right = [q["answer"] for q in test["questions"]]
        r = await c.post(f"/study/tests/{test['id']}/attempts", headers=h,
                         json={"answers": right[:4] + [(right[4] + 1) % 4]})
        assert r.status_code == 201 and r.json()["score"] == 80 and r.json()["wrong"] == [4]
        listed = (await c.get("/study/tests", headers=h)).json()
        assert listed[0]["best_score"] == 80 and listed[0]["attempts"] == 1
        r = await c.post("/study/tests", headers=h, json={"difficulty": "greu", "num_questions": 7})
        assert r.status_code == 422

        # Raportul PDF: fără serviciul Java -> 503; cu el, API-ul îi trimite testul și dă PDF-ul mai departe
        import types

        import httpx

        from app.routers import study as study_router

        monkeypatch.setattr(config, "REPORTS_URL", "")
        assert (await c.get(f"/study/tests/{test['id']}/report", headers=h)).status_code == 503
        sent = {}

        def reports_service(request: httpx.Request) -> httpx.Response:
            sent["url"] = str(request.url)
            sent["body"] = json.loads(request.content)
            return httpx.Response(200, content=b"%PDF-1.7 raport", headers={"Content-Type": "application/pdf"})

        fake_httpx = types.SimpleNamespace(
            AsyncClient=lambda **kw: httpx.AsyncClient(transport=httpx.MockTransport(reports_service), **kw),
            HTTPError=httpx.HTTPError,
        )
        monkeypatch.setattr(study_router, "httpx", fake_httpx)
        monkeypatch.setattr(config, "REPORTS_URL", "http://reports:8080")
        r = await c.get(f"/study/tests/{test['id']}/report", headers=h)
        assert r.status_code == 200 and r.content.startswith(b"%PDF")
        assert r.headers["content-type"] == "application/pdf"
        assert 'filename="raport-test-1.pdf"' in r.headers["content-disposition"]
        assert sent["url"] == "http://reports:8080/reports/test"
        assert sent["body"]["title"] == "Test 1" and len(sent["body"]["questions"]) == 5
        assert sent["body"]["history"][0]["score"] == 80 and sent["body"]["documents"] == []

        def reports_down(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("refused", request=request)

        fake_httpx.AsyncClient = lambda **kw: httpx.AsyncClient(transport=httpx.MockTransport(reports_down), **kw)
        assert (await c.get(f"/study/tests/{test['id']}/report", headers=h)).status_code == 503

        # Izolare între utilizatori
        await c.post("/users/", json={"email": "bob@example.com", "password": "parola1234"})
        tok = (await c.post("/auth/token", data={"username": "bob@example.com", "password": "parola1234"})).json()["access_token"]
        hb = {"Authorization": f"Bearer {tok}"}
        assert (await c.get(f"/documents/{doc_id}", headers=hb)).status_code == 404
        assert (await c.post("/search", headers=hb, json={"query": "Paris"})).json()["results"] == []
        assert (await c.get(f"/study/tests/{test['id']}", headers=hb)).status_code == 404
        assert (await c.get(f"/study/tests/{test['id']}/report", headers=hb)).status_code == 404
        assert (await c.get("/study/tests", headers=hb)).json() == []

        # Ștergere (cu cascadă pe fragmente)
        assert (await c.delete(f"/documents/{doc_id}", headers=h)).status_code == 204
        assert (await c.get(f"/documents/{doc_id}", headers=h)).status_code == 404
        async with engine.connect() as conn:
            n = (await conn.execute(text("SELECT count(*) FROM document_chunks"))).scalar()
        assert n == 0

    await engine.dispose()
