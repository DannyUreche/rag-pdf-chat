# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
"""Dictare vocală: audio înregistrat în browser -> text, cu Whisper (recunoaște singur limba)."""
import logging

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app import config
from app.models import User
from app.schemas import TranscriptionResponse
from app.security import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/speech", tags=["Speech"])


@router.post("/transcribe", response_model=TranscriptionResponse)
async def transcribe(
    audio: UploadFile = File(...),
    language: str | None = Form(None),
    _: User = Depends(get_current_user),
):
    """Transcrie o înregistrare scurtă. Fără `language`, Whisper detectează singur limba
    (română, engleză și multe altele)."""
    if not config.SPEECH_API_KEY:
        raise HTTPException(status_code=503, detail="Dictarea nu este configurată (lipsește GROQ_API_KEY sau OPENAI_API_KEY).")
    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="Înregistrarea este goală.")
    if len(data) > config.MAX_AUDIO_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Înregistrarea depășește {config.MAX_AUDIO_MB} MB.")

    form = {"model": config.SPEECH_MODEL, "response_format": "verbose_json", "temperature": "0"}
    if language:
        form["language"] = language
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=5.0)) as client:
            res = await client.post(
                f"{config.SPEECH_BASE_URL.rstrip('/')}/audio/transcriptions",
                headers={"Authorization": f"Bearer {config.SPEECH_API_KEY}"},
                data=form,
                files={"file": (audio.filename or "audio.webm", data, audio.content_type or "audio/webm")},
            )
    except httpx.HTTPError as exc:
        logger.warning("Transcrierea a eșuat: %s", exc)
        raise HTTPException(status_code=502, detail="Serviciul de transcriere nu răspunde.") from exc
    if res.status_code == 429:
        raise HTTPException(status_code=429, detail="Prea multe cereri de dictare. Încearcă din nou peste câteva secunde.")
    if res.status_code >= 400:
        logger.warning("Transcriere %s: %s", res.status_code, res.text[:300])
        raise HTTPException(status_code=502, detail="Nu am putut transcrie înregistrarea.")
    body = res.json()
    return TranscriptionResponse(text=(body.get("text") or "").strip(), language=body.get("language"))
