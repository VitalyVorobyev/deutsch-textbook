"""`/api/library` — what the studio holds on disk, and its clean-up (`library.py`)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..library import DEFAULT_KEEP, disk_usage, reap
from ..storage import Store
from ..store_lock import StoreBusy


class ReapRequest(BaseModel):
    keep: int = Field(default=DEFAULT_KEEP, ge=1, le=20)


def router(store: Store, repo: Path) -> APIRouter:
    api = APIRouter(prefix="/api/library", tags=["library"])

    @api.get("/disk")
    def disk(keep: int = DEFAULT_KEEP) -> dict[str, Any]:
        return disk_usage(store, repo, max(1, keep))

    @api.post("/reap")
    def clean_up(request: ReapRequest) -> dict[str, Any]:
        try:
            return reap(store, repo, request.keep)
        except StoreBusy as error:
            raise HTTPException(409, str(error)) from error

    return api
