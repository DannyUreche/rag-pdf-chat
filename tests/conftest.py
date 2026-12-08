# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import os

# Testele folosesc o bază de date separată; trebuie setat înainte de importul modulelor app.
os.environ.setdefault(
    "DATABASE_URL", "postgresql+asyncpg://rag_user:rag_password@localhost:5432/rag_test"
)
os.environ.setdefault("AUTO_INIT_DB", "false")
os.environ.pop("ANTHROPIC_API_KEY", None)
os.environ.pop("ANTHROPIC_AUTH_TOKEN", None)
os.environ.setdefault("LLM_PROVIDER", "anthropic")
